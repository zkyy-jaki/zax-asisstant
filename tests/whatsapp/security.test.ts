import crypto from 'node:crypto';
import { describe, it, expect } from 'vitest';
import { verifyMetaSignature, extractAllowedTextMessage } from '../../src/whatsapp/security';

describe('verifyMetaSignature', () => {
  it('returns true for valid sha256 signature and false for missing or tampered signature', () => {
    const body = '{"entry":[]}';
    const secret = 'my-secret';
    const validSig = 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');

    expect(verifyMetaSignature(body, validSig, secret)).toBe(true);
    expect(verifyMetaSignature(body, undefined, secret)).toBe(false);
    expect(verifyMetaSignature(body, 'sha256=deadbeef', secret)).toBe(false);
  });
});

describe('extractAllowedTextMessage', () => {
  const makePayload = (from: string, body = 'besok ada tugas PBO') => ({
    entry: [{ changes: [{ value: { messages: [{ id: 'wamid.1', from, timestamp: '1700000000', type: 'text', text: { body } }] } }] }],
  });

  it('returns IncomingTextMessage when sender matches ALLOWED_USER_PHONE', () => {
    const msg = extractAllowedTextMessage(makePayload('6287712345678'), '6287712345678');
    expect(msg).toEqual({ messageId: 'wamid.1', from: '6287712345678', text: 'besok ada tugas PBO', timestamp: '1700000000' });
  });

  it('returns null for any other sender phone number (anti-hijack guard)', () => {
    expect(extractAllowedTextMessage(makePayload('6281111111111'), '6287712345678')).toBeNull();
  });

  it('returns null for Meta delivery/read status webhooks without messages', () => {
    const statusPayload = { entry: [{ changes: [{ value: { statuses: [{ id: 'wamid.1', status: 'read' }] } }] }] };
    expect(extractAllowedTextMessage(statusPayload, '6287712345678')).toBeNull();
  });

  it('returns null for non-text or empty-text messages from allowed sender', () => {
    const imagePayload = {
      entry: [{ changes: [{ value: { messages: [{ id: 'wamid.2', from: '6287712345678', timestamp: '1700000001', type: 'image' }] } }] }],
    };
    expect(extractAllowedTextMessage(imagePayload, '6287712345678')).toBeNull();
    expect(extractAllowedTextMessage(makePayload('6287712345678', '   '), '6287712345678')).toBeNull();
  });
});
