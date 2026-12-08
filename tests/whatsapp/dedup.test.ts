import { describe, it, expect, vi } from 'vitest';
import { createMessageDeduplicator } from '../../src/whatsapp/dedup';

describe('createMessageDeduplicator', () => {
  it('flags repeated messageId within TTL and allows again after TTL expires', () => {
    vi.useFakeTimers();
    const dedup = createMessageDeduplicator(60_000);
    expect(dedup.isDuplicate('wamid.abc')).toBe(false);
    expect(dedup.isDuplicate('wamid.abc')).toBe(true);
    vi.advanceTimersByTime(61_000);
    expect(dedup.isDuplicate('wamid.abc')).toBe(false);
    vi.useRealTimers();
  });
});
