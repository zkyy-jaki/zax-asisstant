import type { VercelRequest, VercelResponse } from '@vercel/node';
import { parseUserMessage } from '../src/ai/parser';
import { handleUserMessage } from '../src/bot/orchestrator';
import { type AppConfig, loadConfig } from '../src/config';
import { createGoogleAuth } from '../src/google/auth';
import { type CalendarService, createCalendarService } from '../src/google/calendar';
import { createTasksService, type TasksService } from '../src/google/tasks';
import type { IncomingTextMessage } from '../src/types';
import { sendWhatsAppText } from '../src/whatsapp/client';
import { createMessageDeduplicator } from '../src/whatsapp/dedup';
import { extractAllowedTextMessage, verifyMetaSignature } from '../src/whatsapp/security';

export const config = {
  api: {
    bodyParser: false,
  },
};

export interface WebhookHandlerDeps {
  verifyToken: string;
  appSecret: string;
  allowedUserPhone: string;
  onMessage: (message: IncomingTextMessage) => Promise<string>;
  sendReply: (to: string, body: string) => Promise<void>;
  deduplicator?: { isDuplicate(messageId: string): boolean };
}

type WebhookRequestLike = Pick<VercelRequest, 'method' | 'query' | 'headers'> & {
  body?: unknown;
  rawBody?: string | Buffer;
  on?: (event: string, listener: (...args: any[]) => void) => unknown;
  [Symbol.asyncIterator]?: () => AsyncIterator<Buffer | string>;
};

type WebhookResponseLike = Pick<VercelResponse, 'status' | 'send'>;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getNowIsoWib(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const year = shifted.getUTCFullYear();
  const month = pad2(shifted.getUTCMonth() + 1);
  const day = pad2(shifted.getUTCDate());
  const hour = pad2(shifted.getUTCHours());
  const minute = pad2(shifted.getUTCMinutes());
  const second = pad2(shifted.getUTCSeconds());
  return `${year}-${month}-${day}T${hour}:${minute}:${second}+07:00`;
}

async function readStreamViaEvents(req: WebhookRequestLike): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on?.('data', (chunk: Buffer | string) => {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk);
    });
    req.on?.('end', () => {
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on?.('error', (err: unknown) => {
      reject(err);
    });
  });
}

async function readRawBody(req: WebhookRequestLike): Promise<string> {
  if (typeof req.rawBody === 'string') {
    return req.rawBody;
  }
  if (Buffer.isBuffer(req.rawBody)) {
    return req.rawBody.toString('utf8');
  }
  if (typeof req.on === 'function') {
    return readStreamViaEvents(req);
  }
  if (typeof req[Symbol.asyncIterator] === 'function') {
    const chunks: Buffer[] = [];
    for await (const chunk of req as AsyncIterable<Buffer | string>) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
  }
  if (typeof req.body === 'string') {
    return req.body;
  }
  return '';
}

function firstQueryValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Creates the Vercel HTTP handler for Meta webhook verification (GET) and WhatsApp message processing (POST).
 */
export function createWebhookHandler(deps: WebhookHandlerDeps) {
  const deduplicator = deps.deduplicator ?? createMessageDeduplicator();

  return async function webhookHandler(req: WebhookRequestLike, res: WebhookResponseLike): Promise<void> {
    if (req.method === 'GET') {
      const mode = firstQueryValue(req.query?.['hub.mode']);
      const token = firstQueryValue(req.query?.['hub.verify_token']);
      const challenge = firstQueryValue(req.query?.['hub.challenge']) ?? '';

      if (mode === 'subscribe' && deps.verifyToken && token === deps.verifyToken) {
        res.status(200).send(challenge);
        return;
      }

      res.status(403).send('Forbidden');
      return;
    }

    if (req.method !== 'POST') {
      res.status(405).send('Method Not Allowed');
      return;
    }

    const rawBody = await readRawBody(req);
    const signatureHeader = firstQueryValue(req.headers?.['x-hub-signature-256']);
    if (!verifyMetaSignature(rawBody, signatureHeader, deps.appSecret)) {
      res.status(401).send('Invalid signature');
      return;
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      res.status(400).send('Invalid JSON');
      return;
    }

    const message = extractAllowedTextMessage(payload, deps.allowedUserPhone);
    if (!message || deduplicator.isDuplicate(message.messageId)) {
      res.status(200).send('OK');
      return;
    }

    try {
      const reply = await deps.onMessage(message);
      await deps.sendReply(message.from, reply);
    } catch (error) {
      console.error('Webhook processing error:', error);
    }

    res.status(200).send('OK');
  };
}

const defaultDeduplicator = createMessageDeduplicator();

let cachedRuntime: {
  key: string;
  cfg: AppConfig;
  calendar: CalendarService;
  tasks: TasksService;
} | null = null;

function getProductionRuntime(): { cfg: AppConfig; calendar: CalendarService; tasks: TasksService } {
  const cfg = loadConfig();
  const key = `${cfg.googleClientId}:${cfg.googleRefreshToken}:${cfg.allowedUserPhone}`;
  if (!cachedRuntime || cachedRuntime.key !== key) {
    const auth = createGoogleAuth(cfg);
    cachedRuntime = {
      key,
      cfg,
      calendar: createCalendarService(auth),
      tasks: createTasksService(auth),
    };
  }
  return cachedRuntime;
}

/**
 * Production Vercel serverless entrypoint wired from environment variables.
 */
export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method === 'GET') {
    const verifyWebhook = createWebhookHandler({
      verifyToken: process.env.META_VERIFY_TOKEN?.trim() ?? '',
      appSecret: '',
      allowedUserPhone: '',
      onMessage: async () => '',
      sendReply: async () => {},
    });
    await verifyWebhook(req, res);
    return;
  }

  const { cfg, calendar, tasks } = getProductionRuntime();
  const webhook = createWebhookHandler({
    verifyToken: cfg.metaVerifyToken,
    appSecret: cfg.metaAppSecret,
    allowedUserPhone: cfg.allowedUserPhone,
    deduplicator: defaultDeduplicator,
    onMessage: (msg) =>
      handleUserMessage({
        text: msg.text,
        nowIsoWib: getNowIsoWib(),
        deps: {
          parse: (text, nowIsoWib) =>
            parseUserMessage({
              text,
              nowIsoWib,
              apiKey: cfg.geminiApiKey,
            }),
          calendar,
          tasks,
        },
      }),
    sendReply: (to, body) =>
      sendWhatsAppText({
        phoneNumberId: cfg.metaPhoneNumberId,
        accessToken: cfg.metaAccessToken,
        to,
        body,
      }),
  });

  await webhook(req, res);
}
