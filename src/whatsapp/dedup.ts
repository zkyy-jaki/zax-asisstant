const DEFAULT_TTL_MS = 5 * 60 * 1000;

/**
 * Creates an in-memory TTL deduplicator for Meta webhook retries sharing the same message ID.
 */
export function createMessageDeduplicator(ttlMs: number = DEFAULT_TTL_MS): {
  isDuplicate(messageId: string): boolean;
} {
  const seen = new Map<string, number>();

  return {
    isDuplicate(messageId: string): boolean {
      const now = Date.now();
      for (const [id, expiresAt] of seen.entries()) {
        if (expiresAt <= now) {
          seen.delete(id);
        }
      }

      const existingExpiry = seen.get(messageId);
      if (existingExpiry !== undefined && existingExpiry > now) {
        return true;
      }

      seen.set(messageId, now + ttlMs);
      return false;
    },
  };
}
