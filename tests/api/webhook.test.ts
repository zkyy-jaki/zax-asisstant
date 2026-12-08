import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { describe, it, expect, vi } from 'vitest';
import handler, { createWebhookHandler } from '../../api/webhook';

describe('webhook handler', () => {
  it('returns hub.challenge on valid GET verification and 403 on wrong token', async () => {
    const handler = createWebhookHandler({
      verifyToken: 'vt-1',
      appSecret: 'sec',
      allowedUserPhone: '628123',
      onMessage: vi.fn(),
      sendReply: vi.fn(),
    });

    const resOk = { status: vi.fn().mockReturnThis(), send: vi.fn() };
    await handler(
      { method: 'GET', query: { 'hub.mode': 'subscribe', 'hub.verify_token': 'vt-1', 'hub.challenge': '9999' } } as any,
      resOk as any,
    );
    expect(resOk.status).toHaveBeenCalledWith(200);
    expect(resOk.send).toHaveBeenCalledWith('9999');

    const resBad = { status: vi.fn().mockReturnThis(), send: vi.fn() };
    await handler(
      { method: 'GET', query: { 'hub.mode': 'subscribe', 'hub.verify_token': 'wrong', 'hub.challenge': '9999' } } as any,
      resBad as any,
    );
    expect(resBad.status).toHaveBeenCalledWith(403);
  });

  it('returns 401 on invalid signature, silently ignores unauthorized phone, and deduplicates retries', async () => {
    const onMessage = vi.fn().mockResolvedValue('Tercatat!');
    const sendReply = vi.fn().mockResolvedValue(undefined);
    const handler = createWebhookHandler({
      verifyToken: 'vt-1',
      appSecret: 'sec',
      allowedUserPhone: '628123',
      onMessage,
      sendReply,
    });

    const sign = (raw: string) => 'sha256=' + crypto.createHmac('sha256', 'sec').update(raw).digest('hex');

    const resUnauthorizedSig = { status: vi.fn().mockReturnThis(), send: vi.fn() };
    await handler(
      { method: 'POST', headers: { 'x-hub-signature-256': 'sha256=bad' }, rawBody: '{}' } as any,
      resUnauthorizedSig as any,
    );
    expect(resUnauthorizedSig.status).toHaveBeenCalledWith(401);
    expect(onMessage).not.toHaveBeenCalled();

    const strangerRaw = JSON.stringify({
      entry: [{ changes: [{ value: { messages: [{ id: 'm1', from: '628999', timestamp: '1', type: 'text', text: { body: 'halo' } }] } }] }],
    });
    const res1 = { status: vi.fn().mockReturnThis(), send: vi.fn() };
    await handler({ method: 'POST', headers: { 'x-hub-signature-256': sign(strangerRaw) }, rawBody: strangerRaw } as any, res1 as any);
    expect(res1.status).toHaveBeenCalledWith(200);
    expect(onMessage).not.toHaveBeenCalled();
    expect(sendReply).not.toHaveBeenCalled();

    const ownerRaw = JSON.stringify({
      entry: [{ changes: [{ value: { messages: [{ id: 'm2', from: '628123', timestamp: '1', type: 'text', text: { body: 'to do beli pulpen' } }] } }] }],
    });
    const res2 = { status: vi.fn().mockReturnThis(), send: vi.fn() };
    await handler({ method: 'POST', headers: { 'x-hub-signature-256': sign(ownerRaw) }, rawBody: ownerRaw } as any, res2 as any);
    await handler({ method: 'POST', headers: { 'x-hub-signature-256': sign(ownerRaw) }, rawBody: ownerRaw } as any, res2 as any);
    expect(onMessage).toHaveBeenCalledTimes(1);
    expect(sendReply).toHaveBeenCalledTimes(1);
    expect(sendReply).toHaveBeenCalledWith('628123', 'Tercatat!');
  });

  it('verifies HMAC signature from @vercel/node EventEmitter stream without JSON.stringify re-serialization', async () => {
    const onMessage = vi.fn().mockResolvedValue('Oke!');
    const sendReply = vi.fn().mockResolvedValue(undefined);
    const webhook = createWebhookHandler({
      verifyToken: 'vt-1',
      appSecret: 'sec',
      allowedUserPhone: '628123',
      onMessage,
      sendReply,
    });

    // Simulate Meta payload containing escaped forward slash `\/` that JSON.stringify would alter
    const rawPayload =
      '{"entry":[{"changes":[{"value":{"messages":[{"id":"m-stream","from":"628123","timestamp":"1","type":"text","text":{"body":"cek https:\\/\\/example.com"}}]}}]}]}';
    const sig = 'sha256=' + crypto.createHmac('sha256', 'sec').update(rawPayload).digest('hex');

    // Simulate @vercel/node restoreBody: EventEmitter with on('data'/'end'), no Symbol.asyncIterator, and parsed body getter
    const req = new EventEmitter() as any;
    req.method = 'POST';
    req.headers = { 'x-hub-signature-256': sig };
    req.body = JSON.parse(rawPayload);
    const origOn = req.on.bind(req);
    req.on = (event: string, listener: (...args: any[]) => void) => {
      origOn(event, listener);
      if (event === 'end') {
        queueMicrotask(() => {
          req.emit('data', Buffer.from(rawPayload, 'utf8'));
          req.emit('end');
        });
      }
      return req;
    };

    const res = { status: vi.fn().mockReturnThis(), send: vi.fn() };
    await webhook(req, res as any);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(onMessage).toHaveBeenCalledTimes(1);
    expect(sendReply).toHaveBeenCalledWith('628123', 'Oke!');
  });

  it('handles GET webhook verification using only META_VERIFY_TOKEN without requiring all 9 env vars', async () => {
    const prev = process.env.META_VERIFY_TOKEN;
    process.env.META_VERIFY_TOKEN = 'only-verify-token';
    try {
      const res = { status: vi.fn().mockReturnThis(), send: vi.fn() };
      await handler(
        { method: 'GET', query: { 'hub.mode': 'subscribe', 'hub.verify_token': 'only-verify-token', 'hub.challenge': '4242' } } as any,
        res as any,
      );
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.send).toHaveBeenCalledWith('4242');
    } finally {
      if (prev === undefined) delete process.env.META_VERIFY_TOKEN;
      else process.env.META_VERIFY_TOKEN = prev;
    }
  });
});
