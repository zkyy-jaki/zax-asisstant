import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config';

describe('loadConfig', () => {
  it('loads all required env vars and normalizes ALLOWED_USER_PHONE without plus sign', () => {
    const cfg = loadConfig({
      ALLOWED_USER_PHONE: '+6287712345678',
      META_VERIFY_TOKEN: 'verify-123',
      META_APP_SECRET: 'secret-123',
      META_ACCESS_TOKEN: 'token-123',
      META_PHONE_NUMBER_ID: '100200300',
      GEMINI_API_KEY: 'gem-123',
      GOOGLE_CLIENT_ID: 'gc-id',
      GOOGLE_CLIENT_SECRET: 'gc-sec',
      GOOGLE_REFRESH_TOKEN: 'gc-ref',
    });
    expect(cfg.allowedUserPhone).toBe('6287712345678');
    expect(cfg.timezone).toBe('Asia/Jakarta');
  });

  it('throws descriptive error when a required env var is missing', () => {
    expect(() => loadConfig({})).toThrow(/ALLOWED_USER_PHONE/);
  });
});
