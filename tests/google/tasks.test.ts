import { describe, it, expect, vi } from 'vitest';
import { createTasksService } from '../../src/google/tasks';

describe('createTasksService', () => {
  it('auto-creates "Tugas Kuliah" list if missing and inserts task', async () => {
    const listTasklists = vi.fn().mockResolvedValue({ data: { items: [] } });
    const insertTasklist = vi.fn().mockResolvedValue({ data: { id: 'tl-1', title: 'Tugas Kuliah' } });
    const insertTask = vi.fn().mockResolvedValue({ data: { id: 't-1', title: '[PBO] Bikin ERD' } });
    const svc = createTasksService({
      tasklists: { list: listTasklists, insert: insertTasklist },
      tasks: { insert: insertTask, list: vi.fn(), patch: vi.fn() },
    } as any);

    const task = await svc.createTask({ listTitle: 'Tugas Kuliah', title: '[PBO] Bikin ERD', dueIso: '2026-12-10T23:59:00+07:00' });
    expect(insertTasklist).toHaveBeenCalledWith({ requestBody: { title: 'Tugas Kuliah' } });
    expect(task.id).toBe('t-1');
  });

  it('lists open tasks and completes matching task case-insensitively', async () => {
    const listTasklists = vi.fn().mockResolvedValue({
      data: { items: [{ id: 'tl-1', title: 'Tugas Kuliah' }, { id: 'tl-2', title: 'To-Do' }] },
    });
    const listTasks = vi.fn().mockImplementation(({ tasklist }: { tasklist: string }) => {
      if (tasklist === 'tl-1') {
        return Promise.resolve({
          data: { items: [{ id: 't-1', title: '[PBO] Bikin ERD', status: 'needsAction', due: '2026-12-10T16:59:00.000Z' }] },
        });
      }
      return Promise.resolve({ data: { items: [] } });
    });
    const patchTask = vi.fn().mockResolvedValue({ data: { id: 't-1', status: 'completed' } });
    const svc = createTasksService({
      tasklists: { list: listTasklists, insert: vi.fn() },
      tasks: { insert: vi.fn(), list: listTasks, patch: patchTask },
    } as any);

    const open = await svc.listOpenTasks();
    expect(open).toHaveLength(1);
    expect(open[0].title).toBe('[PBO] Bikin ERD');

    const completed = await svc.completeTaskByTitle('erd');
    expect(completed).toEqual({ title: '[PBO] Bikin ERD', listTitle: 'Tugas Kuliah' });
    expect(patchTask).toHaveBeenCalledWith({
      tasklist: 'tl-1',
      task: 't-1',
      requestBody: { status: 'completed' },
    });
  });

  it('preserves Asia/Jakarta calendar date for early-morning 00:00-06:59 WIB due dates', async () => {
    const listTasklists = vi.fn().mockResolvedValue({ data: { items: [{ id: 'tl-1', title: 'Tugas Kuliah' }] } });
    const insertTask = vi.fn().mockResolvedValue({ data: { id: 't-2', title: '[AI] Paper' } });
    const svc = createTasksService({
      tasklists: { list: listTasklists, insert: vi.fn() },
      tasks: { insert: insertTask, list: vi.fn(), patch: vi.fn() },
    } as any);

    await svc.createTask({ listTitle: 'Tugas Kuliah', title: '[AI] Paper', dueIso: '2026-12-10T06:00:00+07:00' });
    expect(insertTask).toHaveBeenCalledWith({
      tasklist: 'tl-1',
      requestBody: {
        title: '[AI] Paper',
        due: '2026-12-10T00:00:00.000Z',
      },
    });
  });

  it('supports "Catatan" list for brain dump notes with notes detail', async () => {
    const listTasklists = vi.fn().mockResolvedValue({ data: { items: [] } });
    const insertTasklist = vi.fn().mockResolvedValue({ data: { id: 'tl-catatan', title: 'Catatan' } });
    const insertTask = vi.fn().mockResolvedValue({ data: { id: 'n-1', title: 'Link Referensi' } });
    const listTasks = vi.fn().mockResolvedValue({
      data: {
        items: [{ id: 'n-1', title: 'Link Referensi', notes: 'https://example.com', status: 'needsAction' }],
      },
    });

    const svc = createTasksService({
      tasklists: { list: listTasklists, insert: insertTasklist },
      tasks: { insert: insertTask, list: listTasks, patch: vi.fn() },
    } as any);

    await svc.createTask({ listTitle: 'Catatan', title: 'Link Referensi', notes: 'https://example.com' });
    expect(insertTasklist).toHaveBeenCalledWith({ requestBody: { title: 'Catatan' } });

    const notes = await svc.listOpenTasks('Catatan');
    expect(notes).toEqual([
      { id: 'n-1', listTitle: 'Catatan', title: 'Link Referensi', notes: 'https://example.com', due: null },
    ]);
  });
});
