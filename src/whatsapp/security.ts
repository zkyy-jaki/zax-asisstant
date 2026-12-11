import crypto from 'node:crypto';
import { normalizePhoneNumber } from '../config';
import type { IncomingTextMessage } from '../types';
import { buildFonnteDedupKey } from './dedup';

/**
 * Validates optional WEBHOOK_SECRET query parameter using constant-time comparison.
 */
export function verifyWebhookSecret(
  providedSecret: string | undefined,
  expectedSecret: string | undefined,
): boolean {
  if (!expectedSecret) {
    return true;
  }
  if (!providedSecret) {
    return false;
  }

  const providedBuf = Buffer.from(providedSecret, 'utf8');
  const expectedBuf = Buffer.from(expectedSecret, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

interface RawFonnteWebhook {
  device?: unknown;
  sender?: unknown;
  message?: unknown;
  member?: unknown;
  name?: unknown;
  timestamp?: unknown;
}

/**
 * Extracts a text message from a Fonnte webhook payload only if:
 * - It is not a group message (member is empty and sender does not end with @g.us)
 * - The normalized sender exactly matches ALLOWED_USER_PHONE
 * - The message text is non-empty
 */
export function extractAllowedTextMessage(
  payload: unknown,
  allowedUserPhone: string,
): IncomingTextMessage | null {
  if (!payload || typeof payload !== 'object' || !allowedUserPhone) {
    return null;
  }

  const normalizedAllowed = normalizePhoneNumber(allowedUserPhone);
  if (!normalizedAllowed) {
    return null;
  }

  const data = payload as RawFonnteWebhook;

  // Ignore group messages
  const memberStr = typeof data.member === 'string' ? data.member.trim() : '';
  if (memberStr.length > 0 || (data.member !== undefined && data.member !== null && typeof data.member !== 'string')) {
    return null;
  }
  if (typeof data.sender !== 'string') {
    return null;
  }
  if (data.sender.trim().toLowerCase().endsWith('@g.us')) {
    return null;
  }

  const normalizedSender = normalizePhoneNumber(data.sender);
  if (normalizedSender !== normalizedAllowed) {
    return null;
  }

  if (typeof data.message !== 'string') {
    return null;
  }
  const text = data.message.trim();
  if (text.length === 0) {
    return null;
  }

  const timestamp =
    typeof data.timestamp === 'string'
      ? data.timestamp.trim()
      : typeof data.timestamp === 'number'
        ? String(data.timestamp)
        : '';

  return {
    messageId: buildFonnteDedupKey(normalizedSender, timestamp, text),
    from: normalizedSender,
    text,
    timestamp,
  };
}
