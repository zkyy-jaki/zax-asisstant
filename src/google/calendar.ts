import { google, type Auth } from 'googleapis';

export interface CalendarEventSummary {
  id: string;
  summary: string;
  startIso: string;
  location?: string;
}

export interface CalendarService {
  createEvent(input: {
    summary: string;
    startIso: string;
    endIso?: string;
    description?: string;
    location?: string;
  }): Promise<{ id: string; summary: string; startIso: string }>;
  listEvents(timeMinIso: string, timeMaxIso: string): Promise<CalendarEventSummary[]>;
  updateEventByTitle(
    query: string,
    newStartIso: string,
    newEndIso?: string,
  ): Promise<{ summary: string; startIso: string } | null>;
  deleteEventByTitle(query: string): Promise<{ summary: string } | null>;
}

interface CalendarEventsApi {
  insert(params: { calendarId: string; requestBody: Record<string, unknown> }): Promise<{ data: any }>;
  list(params: Record<string, unknown>): Promise<{ data: { items?: any[] } }>;
  patch(params: { calendarId: string; eventId: string; requestBody: Record<string, unknown> }): Promise<{ data: any }>;
  delete(params: { calendarId: string; eventId: string }): Promise<unknown>;
}

export interface CalendarClientLike {
  events: CalendarEventsApi;
}

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function addOneHourWibIso(startIso: string): string {
  const ms = Date.parse(startIso);
  if (Number.isNaN(ms)) {
    throw new Error(`Invalid ISO timestamp: ${startIso}`);
  }
  const shifted = new Date(ms + ONE_HOUR_MS + WIB_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = pad2(shifted.getUTCMonth() + 1);
  const day = pad2(shifted.getUTCDate());
  const hour = pad2(shifted.getUTCHours());
  const minute = pad2(shifted.getUTCMinutes());
  const second = pad2(shifted.getUTCSeconds());
  return `${year}-${month}-${day}T${hour}:${minute}:${second}+07:00`;
}

function isCalendarClientLike(value: unknown): value is CalendarClientLike {
  return typeof value === 'object' && value !== null && 'events' in value;
}

/**
 * Creates a Google Calendar service targeting the owner's primary calendar in Asia/Jakarta.
 */
export function createCalendarService(authOrClient: Auth.OAuth2Client | CalendarClientLike): CalendarService {
  const client: CalendarClientLike = isCalendarClientLike(authOrClient)
    ? authOrClient
    : (google.calendar({ version: 'v3', auth: authOrClient }) as unknown as CalendarClientLike);

  async function findEventByTitle(query: string): Promise<{ id: string; summary: string } | null> {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return null;

    const response = await client.events.list({
      calendarId: 'primary',
      q: query,
      singleEvents: true,
      orderBy: 'startTime',
      timeMin: new Date(Date.now() - 7 * 24 * ONE_HOUR_MS).toISOString(),
      maxResults: 25,
    });

    const items = response.data.items ?? [];
    const matches = items.filter(
      (item) => typeof item?.summary === 'string' && item.summary.toLowerCase().includes(normalizedQuery) && item?.id,
    );
    if (matches.length === 0) return null;

    const cutoffMs = Date.now() - ONE_HOUR_MS;
    const upcoming = matches.find((item) => {
      const rawStart = item.start?.dateTime ?? (item.start?.date ? `${item.start.date}T23:59:59+07:00` : '');
      const ms = Date.parse(String(rawStart));
      return !Number.isNaN(ms) && ms >= cutoffMs;
    });
    const match = upcoming ?? matches[0];
    return { id: String(match.id), summary: String(match.summary ?? query) };
  }

  return {
    async createEvent(input) {
      const endIso = input.endIso || addOneHourWibIso(input.startIso);
      const res = await client.events.insert({
        calendarId: 'primary',
        requestBody: {
          summary: input.summary,
          description: input.description,
          location: input.location,
          start: { dateTime: input.startIso, timeZone: 'Asia/Jakarta' },
          end: { dateTime: endIso, timeZone: 'Asia/Jakarta' },
        },
      });
      return {
        id: String(res.data.id ?? ''),
        summary: String(res.data.summary ?? input.summary),
        startIso: String(res.data.start?.dateTime ?? input.startIso),
      };
    },

    async listEvents(timeMinIso, timeMaxIso) {
      const res = await client.events.list({
        calendarId: 'primary',
        timeMin: timeMinIso,
        timeMax: timeMaxIso,
        singleEvents: true,
        orderBy: 'startTime',
      });
      return (res.data.items ?? []).map((item) => ({
        id: String(item.id ?? ''),
        summary: String(item.summary ?? '(Tanpa judul)'),
        startIso: String(item.start?.dateTime ?? item.start?.date ?? ''),
        location: typeof item.location === 'string' ? item.location : undefined,
      }));
    },

    async updateEventByTitle(query, newStartIso, newEndIso) {
      const match = await findEventByTitle(query);
      if (!match) return null;

      const resolvedEndIso = newEndIso || addOneHourWibIso(newStartIso);
      const res = await client.events.patch({
        calendarId: 'primary',
        eventId: match.id,
        requestBody: {
          start: { dateTime: newStartIso, timeZone: 'Asia/Jakarta' },
          end: { dateTime: resolvedEndIso, timeZone: 'Asia/Jakarta' },
        },
      });
      return {
        summary: String(res.data?.summary ?? match.summary),
        startIso: String(res.data?.start?.dateTime ?? newStartIso),
      };
    },

    async deleteEventByTitle(query) {
      const match = await findEventByTitle(query);
      if (!match) return null;

      await client.events.delete({
        calendarId: 'primary',
        eventId: match.id,
      });
      return { summary: match.summary };
    },
  };
}
