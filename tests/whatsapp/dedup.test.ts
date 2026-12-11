import { describe, it, expect, vi } from 'vitest';
import { buildFonnteDedupKey, createMessageDeduplicator } from '../../src/whatsapp/dedup';

describe('createMessageDeduplicator', () => {
  it('flags repeated composite key within 60s default TTL and allows again after TTL expires', () => {
    vi.useFakeTimers();
    const dedup = createMessageDeduplicator();
    const key = buildFonnteDedupKey('6287712345678', '1700000000', 'besok ada tugas PBO');

    expect(key).toBe('6287712345678:1700000000:besok ada tugas PBO');
    expect(dedup.isDuplicate(key)).toBe(false);
    expect(dedup.isDuplicate(key)).toBe(true);
    vi.advanceTimersByTime(61_000);
    expect(dedup.isDuplicate(key)).toBe(false);
    vi.useRealTimers();
  });
});
