import { describe, it, expect, vi } from 'vitest';
import { sendWhatsAppText } from '../../src/whatsapp/client';

describe('sendWhatsAppText', () => {
  it('posts JSON payload to Meta Graph API v21.0 with Bearer token', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => '{}' });
    await sendWhatsAppText({
      phoneNumberId: '100200300',
      accessToken: 'perm-token',
      to: '6287712345678',
      body: 'Tercatat!',
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(mockFetch).toHaveBeenCalledWith(
      'https://graph.facebook.com/v21.0/100200300/messages',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer perm-token', 'Content-Type': 'application/json' }),
      }),
    );
    const bodyArg = JSON.parse(mockFetch.mock.calls[0][1].body as string);
    expect(bodyArg).toEqual({
      messaging_product: 'whatsapp',
      to: '6287712345678',
      type: 'text',
      text: { body: 'Tercatat!' },
    });
  });

  it('throws on non-2xx response from Meta API', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: false, status: 400, text: async () => 'bad request' });
    await expect(
      sendWhatsAppText({ phoneNumberId: '1', accessToken: 't', to: '628', body: 'hi', fetchImpl: mockFetch as unknown as typeof fetch }),
    ).rejects.toThrow(/400/);
  });
});
