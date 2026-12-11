import { describe, it, expect } from 'vitest';
import { verifyWebhookSecret, extractAllowedTextMessage } from '../../src/whatsapp/security';

describe('verifyWebhookSecret', () => {
  it('returns true when WEBHOOK_SECRET is not configured', () => {
    expect(verifyWebhookSecret(undefined, undefined)).toBe(true);
    expect(verifyWebhookSecret('anything', undefined)).toBe(true);
  });

  it('returns true for matching secret and false for missing or mismatched secret', () => {
    expect(verifyWebhookSecret('my-secret', 'my-secret')).toBe(true);
    expect(verifyWebhookSecret(undefined, 'my-secret')).toBe(false);
    expect(verifyWebhookSecret('wrong', 'my-secret')).toBe(false);
  });
});

describe('extractAllowedTextMessage', () => {
  const makePayload = (overrides: Record<string, unknown> = {}) => ({
    device: '628000000000',
    sender: '6287712345678',
    message: 'besok ada tugas PBO',
    member: '',
    name: 'User',
    timestamp: '1700000000',
    ...overrides,
  });

  it('returns IncomingTextMessage when sender matches ALLOWED_USER_PHONE', () => {
    const msg = extractAllowedTextMessage(makePayload(), '6287712345678');
    expect(msg).toEqual({
      messageId: '6287712345678:1700000000:besok ada tugas PBO',
      from: '6287712345678',
      text: 'besok ada tugas PBO',
      timestamp: '1700000000',
    });
  });

  it('normalizes sender starting with 08... or formatted with + / @c.us', () => {
    const msg08 = extractAllowedTextMessage(makePayload({ sender: '087712345678' }), '6287712345678');
    expect(msg08?.from).toBe('6287712345678');

    const msgJid = extractAllowedTextMessage(makePayload({ sender: '6287712345678@c.us' }), '6287712345678');
    expect(msgJid?.from).toBe('6287712345678');
  });

  it('returns null for any other sender phone number (anti-hijack guard)', () => {
    expect(extractAllowedTextMessage(makePayload({ sender: '6281111111111' }), '6287712345678')).toBeNull();
  });

  it('returns null for group messages (member present or sender ending with @g.us)', () => {
    expect(
      extractAllowedTextMessage(makePayload({ member: '6287712345678' }), '6287712345678'),
    ).toBeNull();
    expect(
      extractAllowedTextMessage(makePayload({ sender: '120363012345@g.us' }), '6287712345678'),
    ).toBeNull();
  });

  it('returns null for empty or non-string message from allowed sender', () => {
    expect(extractAllowedTextMessage(makePayload({ message: '   ' }), '6287712345678')).toBeNull();
    expect(extractAllowedTextMessage(makePayload({ message: null }), '6287712345678')).toBeNull();
  });
});
