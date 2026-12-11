import { describe, it, expect, vi } from 'vitest';
import { sendWhatsAppText } from '../../src/whatsapp/client';

describe('sendWhatsAppText', () => {
  it('posts JSON payload to Fonnte /send with raw Authorization token (no Bearer prefix)', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ status: true, id: ['123'] }),
    });

    await sendWhatsAppText({
      fonnteToken: 'fonnte-token-123',
      to: '6287712345678',
      body: 'Tercatat!',
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.fonnte.com/send',
      expect.objectContaining({
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'fonnte-token-123',
        },
        signal: expect.any(AbortSignal),
      }),
    );

    const bodyArg = JSON.parse(mockFetch.mock.calls[0][1].body as string);
    expect(bodyArg).toEqual({
      target: '6287712345678',
      message: 'Tercatat!',
    });
  });

  it('throws on non-2xx HTTP response from Fonnte API', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: false, status: 401, text: async () => 'unauthorized' });
    await expect(
      sendWhatsAppText({
        fonnteToken: 'bad-token',
        to: '6287712345678',
        body: 'hi',
        fetchImpl: mockFetch as unknown as typeof fetch,
      }),
    ).rejects.toThrow(/401/);
  });

  it('throws when Fonnte returns HTTP 200 with { status: false, reason }', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ status: false, reason: 'invalid token' }),
    });
    await expect(
      sendWhatsAppText({
        fonnteToken: 'bad-token',
        to: '6287712345678',
        body: 'hi',
        fetchImpl: mockFetch as unknown as typeof fetch,
      }),
    ).rejects.toThrow(/invalid token/);
  });
});
