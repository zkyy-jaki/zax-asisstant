import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config';

describe('loadConfig', () => {
  it('loads all required env vars, optional WEBHOOK_SECRET, and normalizes ALLOWED_USER_PHONE', () => {
    const cfg = loadConfig({
      ALLOWED_USER_PHONE: '+6287712345678',
      FONNTE_TOKEN: 'fonnte-token-123',
      WEBHOOK_SECRET: 'wh-secret-123',
      GEMINI_API_KEY: 'gem-123',
      GOOGLE_CLIENT_ID: 'gc-id',
      GOOGLE_CLIENT_SECRET: 'gc-sec',
      GOOGLE_REFRESH_TOKEN: 'gc-ref',
    });
    expect(cfg.allowedUserPhone).toBe('6287712345678');
    expect(cfg.fonnteToken).toBe('fonnte-token-123');
    expect(cfg.webhookSecret).toBe('wh-secret-123');
    expect(cfg.timezone).toBe('Asia/Jakarta');
  });

  it('normalizes 08... ALLOWED_USER_PHONE to 628... and treats empty WEBHOOK_SECRET as undefined', () => {
    const cfg = loadConfig({
      ALLOWED_USER_PHONE: '087712345678',
      FONNTE_TOKEN: 'fonnte-token-123',
      WEBHOOK_SECRET: '   ',
      GEMINI_API_KEY: 'gem-123',
      GOOGLE_CLIENT_ID: 'gc-id',
      GOOGLE_CLIENT_SECRET: 'gc-sec',
      GOOGLE_REFRESH_TOKEN: 'gc-ref',
    });
    expect(cfg.allowedUserPhone).toBe('6287712345678');
    expect(cfg.webhookSecret).toBeUndefined();
  });

  it('throws descriptive error when a required env var is missing', () => {
    expect(() => loadConfig({})).toThrow(/ALLOWED_USER_PHONE/);
    expect(() =>
      loadConfig({
        ALLOWED_USER_PHONE: '6287712345678',
      }),
    ).toThrow(/FONNTE_TOKEN/);
  });
});
