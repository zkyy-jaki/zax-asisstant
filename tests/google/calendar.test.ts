import { describe, it, expect, vi } from 'vitest';
import { createCalendarService } from '../../src/google/calendar';

describe('createCalendarService', () => {
  it('creates event with default 1-hour duration in Asia/Jakarta when endIso is omitted', async () => {
    const insert = vi.fn().mockResolvedValue({ data: { id: 'ev-1', summary: 'Rapat', start: { dateTime: '2026-12-10T10:00:00+07:00' } } });
    const svc = createCalendarService({ events: { insert, list: vi.fn(), patch: vi.fn(), delete: vi.fn() } } as any);

    const res = await svc.createEvent({ summary: 'Rapat', startIso: '2026-12-10T10:00:00+07:00' });
    expect(res.id).toBe('ev-1');
    expect(insert.mock.calls[0][0].requestBody.end.dateTime).toBe('2026-12-10T11:00:00+07:00');
  });

  it('lists, updates, and deletes events by title', async () => {
    const list = vi.fn().mockResolvedValue({
      data: {
        items: [
          { id: 'ev-2', summary: 'Rapat Himpunan', start: { dateTime: '2026-12-10T14:00:00+07:00' }, location: 'Ruang 203' },
        ],
      },
    });
    const patch = vi.fn().mockResolvedValue({
      data: { id: 'ev-2', summary: 'Rapat Himpunan', start: { dateTime: '2026-12-10T16:00:00+07:00' } },
    });
    const del = vi.fn().mockResolvedValue({});
    const svc = createCalendarService({ events: { insert: vi.fn(), list, patch, delete: del } } as any);

    const events = await svc.listEvents('2026-12-10T00:00:00+07:00', '2026-12-10T23:59:59+07:00');
    expect(events).toEqual([
      { id: 'ev-2', summary: 'Rapat Himpunan', startIso: '2026-12-10T14:00:00+07:00', location: 'Ruang 203' },
    ]);

    const updated = await svc.updateEventByTitle('rapat', '2026-12-10T16:00:00+07:00');
    expect(updated).toEqual({ summary: 'Rapat Himpunan', startIso: '2026-12-10T16:00:00+07:00' });
    expect(patch.mock.calls[0][0].requestBody.end.dateTime).toBe('2026-12-10T17:00:00+07:00');

    const deleted = await svc.deleteEventByTitle('himpunan');
    expect(deleted).toEqual({ summary: 'Rapat Himpunan' });
    expect(del).toHaveBeenCalledWith({ calendarId: 'primary', eventId: 'ev-2' });
  });
});
