import { google, type Auth } from 'googleapis';

export type TaskListTitle = 'Tugas Kuliah' | 'To-Do' | 'Catatan';

export interface OpenTaskItem {
  id: string;
  listTitle: string;
  title: string;
  notes?: string | null;
  due?: string | null;
}

export interface TasksService {
  ensureTaskList(listTitle: TaskListTitle): Promise<string>;
  createTask(input: {
    listTitle: TaskListTitle;
    title: string;
    notes?: string;
    dueIso?: string | null;
  }): Promise<{ id: string; title: string }>;
  listOpenTasks(listTitle?: TaskListTitle): Promise<OpenTaskItem[]>;
  completeTaskByTitle(query: string): Promise<{ title: string; listTitle: string } | null>;
}

export interface TasksClientLike {
  tasklists: {
    list(params?: Record<string, unknown>): Promise<{ data: { items?: any[] } }>;
    insert(params: { requestBody: { title: string } }): Promise<{ data: any }>;
  };
  tasks: {
    insert(params: { tasklist: string; requestBody: Record<string, unknown> }): Promise<{ data: any }>;
    list(params: Record<string, unknown>): Promise<{ data: { items?: any[] } }>;
    patch(params: { tasklist: string; task: string; requestBody: Record<string, unknown> }): Promise<{ data: any }>;
  };
}

function isTasksClientLike(value: unknown): value is TasksClientLike {
  return typeof value === 'object' && value !== null && 'tasklists' in value && 'tasks' in value;
}

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Google Tasks stores only the UTC calendar date of `due` (`YYYY-MM-DDT00:00:00.000Z`).
 * Convert the WIB calendar date directly so 00:00-06:59 WIB deadlines never shift a day earlier.
 */
function toGoogleTasksDueRfc3339(dueIso: string): string | undefined {
  const parsed = Date.parse(dueIso);
  if (Number.isNaN(parsed)) return undefined;
  const wibDate = new Date(parsed + WIB_OFFSET_MS);
  const year = wibDate.getUTCFullYear();
  const month = pad2(wibDate.getUTCMonth() + 1);
  const day = pad2(wibDate.getUTCDate());
  return `${year}-${month}-${day}T00:00:00.000Z`;
}

/**
 * Creates a Google Tasks service managing the "Tugas Kuliah" and "To-Do" task lists.
 */
export function createTasksService(authOrClient: Auth.OAuth2Client | TasksClientLike): TasksService {
  const client: TasksClientLike = isTasksClientLike(authOrClient)
    ? authOrClient
    : (google.tasks({ version: 'v1', auth: authOrClient }) as unknown as TasksClientLike);

  const listIdCache = new Map<TaskListTitle, string>();

  async function ensureTaskList(listTitle: TaskListTitle): Promise<string> {
    const cached = listIdCache.get(listTitle);
    if (cached) return cached;

    const listed = await client.tasklists.list({ maxResults: 100 });
    const items = listed.data.items ?? [];
    for (const item of items) {
      if (item?.title === 'Tugas Kuliah' || item?.title === 'To-Do' || item?.title === 'Catatan') {
        if (item.id) {
          listIdCache.set(item.title, String(item.id));
        }
      }
    }

    const foundId = listIdCache.get(listTitle);
    if (foundId) return foundId;

    const created = await client.tasklists.insert({
      requestBody: { title: listTitle },
    });
    const createdId = String(created.data.id ?? '');
    listIdCache.set(listTitle, createdId);
    return createdId;
  }

  async function listOpenTasks(listTitle?: TaskListTitle): Promise<OpenTaskItem[]> {
    const targetLists: TaskListTitle[] = listTitle ? [listTitle] : ['Tugas Kuliah', 'To-Do'];
    const results: OpenTaskItem[] = [];

    for (const currentList of targetLists) {
      const tasklistId = await ensureTaskList(currentList);
      const res = await client.tasks.list({
        tasklist: tasklistId,
        showCompleted: false,
        showHidden: false,
        maxResults: 100,
      });
      for (const item of res.data.items ?? []) {
        if (item?.status === 'completed' || !item?.id) continue;
        results.push({
          id: String(item.id),
          listTitle: currentList,
          title: String(item.title ?? '(Tanpa judul)'),
          notes: typeof item.notes === 'string' ? item.notes : null,
          due: typeof item.due === 'string' ? item.due : null,
        });
      }
    }

    return results;
  }

  return {
    ensureTaskList,

    async createTask(input) {
      const tasklistId = await ensureTaskList(input.listTitle);
      const requestBody: Record<string, unknown> = {
        title: input.title,
      };
      if (input.notes) {
        requestBody.notes = input.notes;
      }
      if (input.dueIso) {
        const formattedDue = toGoogleTasksDueRfc3339(input.dueIso);
        if (formattedDue) {
          requestBody.due = formattedDue;
        }
      }

      const res = await client.tasks.insert({
        tasklist: tasklistId,
        requestBody,
      });

      return {
        id: String(res.data.id ?? ''),
        title: String(res.data.title ?? input.title),
      };
    },

    listOpenTasks,

    async completeTaskByTitle(query) {
      const normalizedQuery = query.trim().toLowerCase();
      if (!normalizedQuery) return null;

      const openTasks = await listOpenTasks();
      const match = openTasks.find((t) => t.title.toLowerCase().includes(normalizedQuery));
      if (!match) return null;

      const tasklistId = await ensureTaskList(match.listTitle as TaskListTitle);
      await client.tasks.patch({
        tasklist: tasklistId,
        task: match.id,
        requestBody: { status: 'completed' },
      });

      return {
        title: match.title,
        listTitle: match.listTitle,
      };
    },
  };
}
