export interface AppConfig {
  allowedUserPhone: string;
  metaVerifyToken: string;
  metaAppSecret: string;
  metaAccessToken: string;
  metaPhoneNumberId: string;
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

/**
 * Loads and validates all 9 required environment variables and normalizes ALLOWED_USER_PHONE to digits only.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const rawPhone = requireEnv(env, 'ALLOWED_USER_PHONE');
  const allowedUserPhone = rawPhone.replace(/\D/g, '');
  if (!allowedUserPhone) {
    throw new Error('Invalid environment variable ALLOWED_USER_PHONE: must contain digits');
  }

  return {
    allowedUserPhone,
    metaVerifyToken: requireEnv(env, 'META_VERIFY_TOKEN'),
    metaAppSecret: requireEnv(env, 'META_APP_SECRET'),
    metaAccessToken: requireEnv(env, 'META_ACCESS_TOKEN'),
    metaPhoneNumberId: requireEnv(env, 'META_PHONE_NUMBER_ID'),
    geminiApiKey: requireEnv(env, 'GEMINI_API_KEY'),
    googleClientId: requireEnv(env, 'GOOGLE_CLIENT_ID'),
    googleClientSecret: requireEnv(env, 'GOOGLE_CLIENT_SECRET'),
    googleRefreshToken: requireEnv(env, 'GOOGLE_REFRESH_TOKEN'),
    timezone: 'Asia/Jakarta',
  };
}
