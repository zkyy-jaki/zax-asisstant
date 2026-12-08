import { google } from 'googleapis';
import type { OAuth2Client } from 'google-auth-library';
import type { AppConfig } from '../config';

/**
 * Creates a configured Google OAuth2 client backed by the long-lived refresh token.
 */
export function createGoogleAuth(
  config: Pick<AppConfig, 'googleClientId' | 'googleClientSecret' | 'googleRefreshToken'>,
): OAuth2Client {
  const oauth2Client = new google.auth.OAuth2(
    config.googleClientId,
    config.googleClientSecret,
  );
  oauth2Client.setCredentials({
    refresh_token: config.googleRefreshToken,
  });
  return oauth2Client;
}
