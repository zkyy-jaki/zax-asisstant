export interface SendWhatsAppTextParams {
  phoneNumberId: string;
  accessToken: string;
  to: string;
  body: string;
  fetchImpl?: typeof fetch;
}

/**
 * Sends a plain-text WhatsApp reply via Meta Graph API v21.0.
 */
export async function sendWhatsAppText(params: SendWhatsAppTextParams): Promise<void> {
  const fetchFn = params.fetchImpl ?? fetch;
  const url = `https://graph.facebook.com/v21.0/${params.phoneNumberId}/messages`;

  const response = await fetchFn(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: params.to,
      type: 'text',
      text: { body: params.body },
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(`Meta WhatsApp API error (${response.status}): ${errorText}`);
  }
}
