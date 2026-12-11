export interface SendWhatsAppTextParams {
  fonnteToken: string;
  to: string;
  body: string;
  fetchImpl?: typeof fetch;
}

interface FonnteSendResponse {
  status?: boolean;
  reason?: string;
}

/**
 * Sends a plain-text WhatsApp reply via Fonnte API (https://api.fonnte.com/send).
 */
export async function sendWhatsAppText(params: SendWhatsAppTextParams): Promise<void> {
  const fetchFn = params.fetchImpl ?? fetch;
  const url = 'https://api.fonnte.com/send';
  const startedAt = Date.now();
  console.log('[FONNTE_START]', { target: params.to });

  try {
    const response = await fetchFn(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: params.fonnteToken,
      },
      body: JSON.stringify({
        target: params.to,
        message: params.body,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(`Fonnte API error (${response.status}): ${errorText}`);
    }

    const rawText = await response.text().catch(() => '');
    if (rawText) {
      let parsed: FonnteSendResponse | null = null;
      try {
        parsed = JSON.parse(rawText) as FonnteSendResponse;
      } catch {
        // Non-JSON 2xx response is treated as success
      }
      if (parsed && parsed.status === false) {
        const reason = typeof parsed.reason === 'string' && parsed.reason ? parsed.reason : 'Unknown error';
        throw new Error(`Fonnte API error: ${reason}`);
      }
    }
  } finally {
    console.log('[FONNTE_DONE]', { target: params.to, durationMs: Date.now() - startedAt });
  }
}
