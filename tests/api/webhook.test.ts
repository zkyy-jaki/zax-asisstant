import { describe, it, expect, vi } from 'vitest';
import handler, { createWebhookHandler } from '../../api/webhook';

describe('webhook handler', () => {
  it('returns health check JSON on GET without requiring env vars', async () => {
    const res = { status: vi.fn().mockReturnThis(), send: vi.fn(), json: vi.fn() };
    await handler({ method: 'GET', query: {} } as any, res as any);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ ok: true, service: 'wa-daily-bot-fonnte' });
  });

  it('rejects wrong or missing WEBHOOK_SECRET with 401', async () => {
    const onMessage = vi.fn();
    const sendReply = vi.fn();
    const webhook = createWebhookHandler({
      webhookSecret: 'top-secret',
      allowedUserPhone: '628123',
      onMessage,
      sendReply,
    });

    const resMissing = { status: vi.fn().mockReturnThis(), send: vi.fn() };
    await webhook(
      {
        method: 'POST',
        query: {},
        body: { sender: '628123', message: 'halo', timestamp: '1700000000' },
      } as any,
      resMissing as any,
    );
    expect(resMissing.status).toHaveBeenCalledWith(401);
    expect(onMessage).not.toHaveBeenCalled();
    expect(sendReply).not.toHaveBeenCalled();

    const resWrong = { status: vi.fn().mockReturnThis(), send: vi.fn() };
    await webhook(
      {
        method: 'POST',
        query: { secret: 'wrong-secret' },
        body: { sender: '628123', message: 'halo', timestamp: '1700000000' },
      } as any,
      resWrong as any,
    );
    expect(resWrong.status).toHaveBeenCalledWith(401);
    expect(onMessage).not.toHaveBeenCalled();
    expect(sendReply).not.toHaveBeenCalled();
  });

  it('silently ignores stranger phones and group messages with 200 OK and 0 AI/Google/reply calls', async () => {
    const onMessage = vi.fn();
    const sendReply = vi.fn();
    const webhook = createWebhookHandler({
      webhookSecret: 'sec-1',
      allowedUserPhone: '628123',
      onMessage,
      sendReply,
    });

    const resStranger = { status: vi.fn().mockReturnThis(), send: vi.fn() };
    await webhook(
      {
        method: 'POST',
        query: { secret: 'sec-1' },
        body: { sender: '628999', message: 'halo', timestamp: '1700000001' },
      } as any,
      resStranger as any,
    );
    expect(resStranger.status).toHaveBeenCalledWith(200);

    const resGroupMember = { status: vi.fn().mockReturnThis(), send: vi.fn() };
    await webhook(
      {
        method: 'POST',
        query: { secret: 'sec-1' },
        body: { sender: '628123', member: '628123', message: 'halo grup', timestamp: '1700000002' },
      } as any,
      resGroupMember as any,
    );
    expect(resGroupMember.status).toHaveBeenCalledWith(200);

    const resGroupJid = { status: vi.fn().mockReturnThis(), send: vi.fn() };
    await webhook(
      {
        method: 'POST',
        query: { secret: 'sec-1' },
        body: { sender: '120363000111@g.us', message: 'halo grup', timestamp: '1700000003' },
      } as any,
      resGroupJid as any,
    );
    expect(resGroupJid.status).toHaveBeenCalledWith(200);

    expect(onMessage).not.toHaveBeenCalled();
    expect(sendReply).not.toHaveBeenCalled();
  });

  it('processes valid owner message, deduplicates retries, and sends reply via Fonnte', async () => {
    const onMessage = vi.fn().mockResolvedValue('Tercatat!');
    const sendReply = vi.fn().mockResolvedValue(undefined);
    const webhook = createWebhookHandler({
      allowedUserPhone: '628123',
      onMessage,
      sendReply,
    });

    const payload = {
      device: '628000',
      sender: '08123',
      message: 'to do beli pulpen',
      member: '',
      name: 'Owner',
      timestamp: '1700000004',
    };

    const res1 = { status: vi.fn().mockReturnThis(), send: vi.fn() };
    const res2 = { status: vi.fn().mockReturnThis(), send: vi.fn() };
    await webhook({ method: 'POST', query: {}, body: payload } as any, res1 as any);
    await webhook({ method: 'POST', query: {}, body: payload } as any, res2 as any);

    expect(res1.status).toHaveBeenCalledWith(200);
    expect(res2.status).toHaveBeenCalledWith(200);
    expect(onMessage).toHaveBeenCalledTimes(1);
    expect(sendReply).toHaveBeenCalledTimes(1);
    expect(sendReply).toHaveBeenCalledWith('628123', 'Tercatat!');
  });

  it('always returns 200 OK on invalid JSON or internal timeout/error to prevent Fonnte retry storm, and 405 on unsupported method', async () => {
    const webhook = createWebhookHandler({
      allowedUserPhone: '628123',
      onMessage: vi.fn(),
      sendReply: vi.fn(),
    });

    const resInvalidJson = { status: vi.fn().mockReturnThis(), send: vi.fn() };
    await webhook({ method: 'POST', query: {}, body: '{invalid' } as any, resInvalidJson as any);
    expect(resInvalidJson.status).toHaveBeenCalledWith(200);

    const slowWebhook = createWebhookHandler({
      allowedUserPhone: '628123',
      timeoutMs: 20,
      onMessage: () => new Promise((resolve) => setTimeout(() => resolve('late'), 200)),
      sendReply: vi.fn(),
    });
    const resTimeout = { status: vi.fn().mockReturnThis(), send: vi.fn() };
    await slowWebhook(
      {
        method: 'POST',
        query: {},
        body: { sender: '628123', message: 'cek jadwal', timestamp: '1700000005' },
      } as any,
      resTimeout as any,
    );
    expect(resTimeout.status).toHaveBeenCalledWith(200);

    const res405 = { status: vi.fn().mockReturnThis(), send: vi.fn() };
    await webhook({ method: 'PUT', query: {} } as any, res405 as any);
    expect(res405.status).toHaveBeenCalledWith(405);
  });
});
