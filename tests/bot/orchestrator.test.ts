import { describe, it, expect, vi } from 'vitest';
import { handleUserMessage } from '../../src/bot/orchestrator';

describe('handleUserMessage', () => {
  it('syncs assignment with deadline to both Google Tasks and Google Calendar, and assignment without deadline to Tasks only', async () => {
    const calendar = { createEvent: vi.fn().mockResolvedValue({ id: 'e1', summary: 'Deadline: [PBO] ERD', startIso: '2026-12-10T23:59:00+07:00' }), listEvents: vi.fn(), updateEventByTitle: vi.fn(), deleteEventByTitle: vi.fn() };
    const tasks = { ensureTaskList: vi.fn(), createTask: vi.fn().mockResolvedValue({ id: 't1', title: '[PBO] ERD' }), listOpenTasks: vi.fn(), completeTaskByTitle: vi.fn() };

    const reply1 = await handleUserMessage({
      text: 'tugas PBO ERD besok 23.59',
      nowIsoWib: '2026-12-09T09:00:00+07:00',
      deps: { parse: async () => [{ type: 'add_assignment', title: 'ERD', course: 'PBO', dueIso: '2026-12-10T23:59:00+07:00' }], calendar, tasks },
    });
    expect(tasks.createTask).toHaveBeenCalledTimes(1);
    expect(calendar.createEvent).toHaveBeenCalledTimes(1);
    expect(reply1).toContain('Google Tasks');
    expect(reply1).toContain('Google Calendar');

    calendar.createEvent.mockClear();
    await handleUserMessage({
      text: 'ada tugas kalkulus',
      nowIsoWib: '2026-12-09T09:00:00+07:00',
      deps: { parse: async () => [{ type: 'add_assignment', title: 'Latihan', course: 'Kalkulus', dueIso: null }], calendar, tasks },
    });
    expect(calendar.createEvent).not.toHaveBeenCalled();
  });

  it('returns friendly Indonesian fallback message when parser or Google API fails', async () => {
    const reply = await handleUserMessage({
      text: 'cek jadwal',
      nowIsoWib: '2026-12-09T09:00:00+07:00',
      deps: { parse: async () => { throw new Error('429 quota'); }, calendar: {} as any, tasks: {} as any },
    });
    expect(reply).toMatch(/maaf|gagal|coba lagi/i);
  });

  it('handles multi-item partial Google failure without crashing and executes remaining actions', async () => {
    const calendar = {
      createEvent: vi.fn().mockRejectedValue(new Error('Google Calendar 503')),
      listEvents: vi.fn(),
      updateEventByTitle: vi.fn(),
      deleteEventByTitle: vi.fn(),
    };
    const tasks = {
      ensureTaskList: vi.fn(),
      createTask: vi.fn().mockResolvedValue({ id: 't2', title: 'Beli pulpen' }),
      listOpenTasks: vi.fn(),
      completeTaskByTitle: vi.fn(),
    };

    const reply = await handleUserMessage({
      text: 'beli pulpen sama rapat jam 10',
      nowIsoWib: '2026-12-09T09:00:00+07:00',
      deps: {
        parse: async () => [
          { type: 'add_todo', title: 'Beli pulpen' },
          { type: 'add_schedule', title: 'Rapat', startIso: '2026-12-10T10:00:00+07:00' },
        ],
        calendar,
        tasks,
      },
    });

    expect(reply).toContain('Beli pulpen');
    expect(reply).toMatch(/gagal/i);
  });

  it('handles list_items, complete_item, update_schedule, delete_schedule, and clarify', async () => {
    const calendar = {
      createEvent: vi.fn(),
      listEvents: vi.fn().mockResolvedValue([{ id: 'e1', summary: 'Kuliah PBO', startIso: '2026-12-10T08:00:00+07:00', location: 'Ruang 101' }]),
      updateEventByTitle: vi.fn().mockResolvedValue({ summary: 'Kuliah PBO', startIso: '2026-12-10T09:00:00+07:00' }),
      deleteEventByTitle: vi.fn().mockResolvedValue({ summary: 'Rapat Lama' }),
    };
    const tasks = {
      ensureTaskList: vi.fn(),
      createTask: vi.fn(),
      listOpenTasks: vi.fn().mockResolvedValue([{ id: 't1', listTitle: 'Tugas Kuliah', title: '[PBO] ERD', due: '2026-12-10T16:59:00.000Z' }]),
      completeTaskByTitle: vi.fn().mockResolvedValue({ title: '[PBO] ERD', listTitle: 'Tugas Kuliah' }),
    };

    const listReply = await handleUserMessage({
      text: 'lihat semua',
      nowIsoWib: '2026-12-09T09:00:00+07:00',
      deps: { parse: async () => [{ type: 'list_items', target: 'all' }], calendar, tasks },
    });
    expect(listReply).toContain('Kuliah PBO');
    expect(listReply).toContain('[PBO] ERD');

    const updateDeleteCompleteReply = await handleUserMessage({
      text: 'update hapus selesai',
      nowIsoWib: '2026-12-09T09:00:00+07:00',
      deps: {
        parse: async () => [
          { type: 'update_schedule', query: 'PBO', newStartIso: '2026-12-10T09:00:00+07:00' },
          { type: 'delete_schedule', query: 'Rapat Lama' },
          { type: 'complete_item', query: 'ERD' },
        ],
        calendar,
        tasks,
      },
    });
    expect(updateDeleteCompleteReply).toContain('diperbarui');
    expect(updateDeleteCompleteReply).toContain('dihapus');
    expect(updateDeleteCompleteReply).toContain('Selesai');

    const clarifyReply = await handleUserMessage({
      text: 'besok rapat',
      nowIsoWib: '2026-12-09T09:00:00+07:00',
      deps: { parse: async () => [{ type: 'clarify', question: 'Mulai jam berapa?' }], calendar, tasks },
    });
    expect(clarifyReply).toBe('Mulai jam berapa?');
  });

  it('formats Google Tasks due dates and all-day calendar events without fabricated 07.00 WIB', async () => {
    const calendar = {
      createEvent: vi.fn(),
      listEvents: vi.fn().mockResolvedValue([{ id: 'e1', summary: 'Libur Kampus', startIso: '2026-12-10' }]),
      updateEventByTitle: vi.fn(),
      deleteEventByTitle: vi.fn(),
    };
    const tasks = {
      ensureTaskList: vi.fn(),
      createTask: vi.fn(),
      listOpenTasks: vi.fn().mockResolvedValue([{ id: 't1', listTitle: 'Tugas Kuliah', title: '[PBO] ERD', due: '2026-12-10T00:00:00.000Z' }]),
      completeTaskByTitle: vi.fn(),
    };

    const reply = await handleUserMessage({
      text: 'lihat semua',
      nowIsoWib: '2026-12-09T09:00:00+07:00',
      deps: { parse: async () => [{ type: 'list_items', target: 'all' }], calendar, tasks },
    });

    expect(reply).not.toContain('07.00');
    expect(reply).not.toContain('07:00');
    expect(reply).toContain('10 Des');
  });

  it('reports Google Tasks success even if Google Calendar reminder creation fails in add_assignment', async () => {
    const calendar = {
      createEvent: vi.fn().mockRejectedValue(new Error('Calendar unavailable')),
      listEvents: vi.fn(),
      updateEventByTitle: vi.fn(),
      deleteEventByTitle: vi.fn(),
    };
    const tasks = {
      ensureTaskList: vi.fn(),
      createTask: vi.fn().mockResolvedValue({ id: 't1', title: '[PBO] ERD' }),
      listOpenTasks: vi.fn(),
      completeTaskByTitle: vi.fn(),
    };

    const reply = await handleUserMessage({
      text: 'tugas PBO ERD besok 23.59',
      nowIsoWib: '2026-12-09T09:00:00+07:00',
      deps: { parse: async () => [{ type: 'add_assignment', title: 'ERD', course: 'PBO', dueIso: '2026-12-10T23:59:00+07:00' }], calendar, tasks },
    });

    expect(reply).toContain('Google Tasks');
    expect(reply).toMatch(/Google Calendar.*gagal|gagal.*Google Calendar/i);
  });

  it('handles add_note and list_notes for brain dump into "Catatan" list', async () => {
    const calendar = { createEvent: vi.fn(), listEvents: vi.fn(), updateEventByTitle: vi.fn(), deleteEventByTitle: vi.fn() };
    const tasks = {
      ensureTaskList: vi.fn(),
      createTask: vi.fn().mockResolvedValue({ id: 'n1', title: 'Rangkuman Interview' }),
      listOpenTasks: vi.fn().mockResolvedValue([
        { id: 'n1', listTitle: 'Catatan', title: 'Rangkuman Interview', notes: 'User ramah, fokus React' },
      ]),
      completeTaskByTitle: vi.fn(),
    };

    const addReply = await handleUserMessage({
      text: 'catat rangkuman interview: user ramah, fokus React',
      nowIsoWib: '2026-12-09T09:00:00+07:00',
      deps: {
        parse: async () => [{ type: 'add_note', title: 'Rangkuman Interview', notes: 'User ramah, fokus React' }],
        calendar,
        tasks,
      },
    });

    expect(tasks.createTask).toHaveBeenCalledWith({
      listTitle: 'Catatan',
      title: 'Rangkuman Interview',
      notes: 'User ramah, fokus React',
    });
    expect(addReply).toContain('Catatan');
    expect(addReply).toContain('Rangkuman Interview');

    const listReply = await handleUserMessage({
      text: 'liat catatan aku',
      nowIsoWib: '2026-12-09T09:00:00+07:00',
      deps: {
        parse: async () => [{ type: 'list_notes' }],
        calendar,
        tasks,
      },
    });

    expect(tasks.listOpenTasks).toHaveBeenCalledWith('Catatan');
    expect(listReply).toContain('Rangkuman Interview');
    expect(listReply).toContain('User ramah, fokus React');
  });
});
