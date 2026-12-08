import crypto from 'node:crypto';
import type { IncomingTextMessage } from '../types';

/**
 * Verifies Meta's X-Hub-Signature-256 HMAC-SHA256 header using constant-time comparison.
 */
export function verifyMetaSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  appSecret: string,
): boolean {
  if (!signatureHeader || !appSecret || !signatureHeader.startsWith('sha256=')) {
    return false;
  }

  const expected = 'sha256=' + crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  const providedBuf = Buffer.from(signatureHeader, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');

  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

interface RawMetaWebhook {
  entry?: Array<{
    changes?: Array<{
      value?: {
        messages?: Array<{
          id?: unknown;
          from?: unknown;
          timestamp?: unknown;
          type?: unknown;
          text?: { body?: unknown };
        }>;
      };
    }>;
  }>;
}

/**
 * Extracts a text message only if the sender exactly matches the single whitelisted phone number.
 */
export function extractAllowedTextMessage(
  payload: unknown,
  allowedUserPhone: string,
): IncomingTextMessage | null {
  if (!payload || typeof payload !== 'object' || !allowedUserPhone) {
    return null;
  }

  const normalizedAllowed = allowedUserPhone.replace(/\D/g, '');
  if (!normalizedAllowed) {
    return null;
  }

  const data = payload as RawMetaWebhook;
  const entries = Array.isArray(data.entry) ? data.entry : [];

  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const messages = Array.isArray(change?.value?.messages) ? change.value.messages : [];
      for (const msg of messages) {
        if (!msg || typeof msg !== 'object') continue;
        const normalizedFrom = typeof msg.from === 'string' ? msg.from.replace(/\D/g, '') : '';
        if (normalizedFrom !== normalizedAllowed) {
          continue;
        }
        if (msg.type !== 'text') {
          continue;
        }
        const body = msg.text?.body;
        if (typeof body !== 'string' || body.trim().length === 0) {
          continue;
        }
        if (typeof msg.id !== 'string' || msg.id.length === 0) {
          continue;
        }
        return {
          messageId: msg.id,
          from: normalizedFrom,
          text: body.trim(),
          timestamp: typeof msg.timestamp === 'string' ? msg.timestamp : String(msg.timestamp ?? ''),
        };
      }
    }
  }

  return null;
}
