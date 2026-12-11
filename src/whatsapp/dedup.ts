const DEFAULT_TTL_MS = 60 * 1000;

/**
 * Builds a deduplication key from Fonnte webhook fields (sender, timestamp, message).
 */
export function buildFonnteDedupKey(
  sender: string,
  timestamp: string | number | undefined,
  message: string,
): string {
  return `${sender}:${timestamp ?? ''}:${message}`;
}

/**
 * Creates an in-memory TTL deduplicator for Fonnte webhook retries.
 */
export function createMessageDeduplicator(ttlMs: number = DEFAULT_TTL_MS): {
  isDuplicate(messageKey: string): boolean;
} {
  const seen = new Map<string, number>();

  return {
    isDuplicate(messageKey: string): boolean {
      const now = Date.now();
      for (const [id, expiresAt] of seen.entries()) {
        if (expiresAt <= now) {
          seen.delete(id);
        }
      }

      const existingExpiry = seen.get(messageKey);
      if (existingExpiry !== undefined && existingExpiry > now) {
        return true;
      }

      seen.set(messageKey, now + ttlMs);
      return false;
    },
  };
}
