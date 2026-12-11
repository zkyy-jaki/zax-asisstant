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
import { extractAllowedTextMessage, verifyWebhookSecret } from '../src/whatsapp/security';

export interface WebhookHandlerDeps {
  webhookSecret?: string;
  allowedUserPhone: string;
  onMessage: (message: IncomingTextMessage) => Promise<string>;
  sendReply: (to: string, body: string) => Promise<void>;
  deduplicator?: { isDuplicate(messageId: string): boolean };
}

type WebhookRequestLike = Pick<VercelRequest, 'method' | 'query' | 'headers'> & {
  body?: unknown;
};

type WebhookResponseLike = Pick<VercelResponse, 'status' | 'send'> & {
  json?: (body: unknown) => unknown;
};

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

function firstQueryValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseRequestBody(body: unknown): { ok: true; payload: unknown } | { ok: false } {
  if (typeof body === 'string') {
    if (!body.trim()) {
      return { ok: false };
    }
    try {
      return { ok: true, payload: JSON.parse(body) };
    } catch {
      return { ok: false };
    }
  }
  if (body && typeof body === 'object') {
    return { ok: true, payload: body };
  }
  return { ok: false };
}

/**
 * Creates the Vercel HTTP handler for Fonnte health check (GET) and WhatsApp message processing (POST).
 */
export function createWebhookHandler(deps: WebhookHandlerDeps) {
  const deduplicator = deps.deduplicator ?? createMessageDeduplicator();

  return async function webhookHandler(req: WebhookRequestLike, res: WebhookResponseLike): Promise<void> {
    if (req.method === 'GET') {
      const healthBody = { ok: true, service: 'wa-daily-bot-fonnte' };
      const statusRes = res.status(200) as WebhookResponseLike;
      if (typeof statusRes.json === 'function') {
        statusRes.json(healthBody);
      } else {
        statusRes.send(JSON.stringify(healthBody));
      }
      return;
    }

    if (req.method !== 'POST') {
      res.status(405).send('Method Not Allowed');
      return;
    }

    const providedSecret = firstQueryValue(req.query?.secret);
    if (!verifyWebhookSecret(providedSecret, deps.webhookSecret)) {
      res.status(401).send('Unauthorized');
      return;
    }

    const parsed = parseRequestBody(req.body);
    if (!parsed.ok) {
      res.status(400).send('Invalid JSON');
      return;
    }

    const message = extractAllowedTextMessage(parsed.payload, deps.allowedUserPhone);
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
  const key = `${cfg.googleClientId}:${cfg.googleRefreshToken}:${cfg.allowedUserPhone}:${cfg.fonnteToken}:${cfg.webhookSecret ?? ''}`;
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
    const healthHandler = createWebhookHandler({
      allowedUserPhone: '',
      onMessage: async () => '',
      sendReply: async () => {},
    });
    await healthHandler(req, res);
    return;
  }

  const { cfg, calendar, tasks } = getProductionRuntime();
  const webhook = createWebhookHandler({
    webhookSecret: cfg.webhookSecret,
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
        fonnteToken: cfg.fonnteToken,
        to,
        body,
      }),
  });

  await webhook(req, res);
}
