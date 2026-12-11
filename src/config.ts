export interface AppConfig {
  allowedUserPhone: string;
  fonnteToken: string;
  webhookSecret?: string;
  geminiApiKey: string;
  googleClientId: string;
  googleClientSecret: string;
  googleRefreshToken: string;
  timezone: 'Asia/Jakarta';
}

function requireEnv(env: NodeJS.ProcessEnv, key: string): string {
  const value = env[key]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

function optionalEnv(env: NodeJS.ProcessEnv, key: string): string | undefined {
  const value = env[key]?.trim();
  return value ? value : undefined;
}

/**
 * Normalizes a phone number to digits-only 628... format without '+'.
 */
export function normalizePhoneNumber(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) {
    return '';
  }
  return digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
}

/**
 * Loads and validates required environment variables and normalizes ALLOWED_USER_PHONE to 628... format.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const rawPhone = requireEnv(env, 'ALLOWED_USER_PHONE');
  const allowedUserPhone = normalizePhoneNumber(rawPhone);
  if (!allowedUserPhone) {
    throw new Error('Invalid environment variable ALLOWED_USER_PHONE: must contain digits');
  }

  return {
    allowedUserPhone,
    fonnteToken: requireEnv(env, 'FONNTE_TOKEN'),
    webhookSecret: optionalEnv(env, 'WEBHOOK_SECRET'),
    geminiApiKey: requireEnv(env, 'GEMINI_API_KEY'),
    googleClientId: requireEnv(env, 'GOOGLE_CLIENT_ID'),
    googleClientSecret: requireEnv(env, 'GOOGLE_CLIENT_SECRET'),
    googleRefreshToken: requireEnv(env, 'GOOGLE_REFRESH_TOKEN'),
    timezone: 'Asia/Jakarta',
  };
}
