import type { CalendarService } from '../google/calendar';
import type { TasksService } from '../google/tasks';
import type { BotAction } from '../types';

export interface HandleUserMessageParams {
  text: string;
  nowIsoWib: string;
  deps: {
    parse: (text: string, nowIsoWib: string) => Promise<BotAction[]>;
    calendar: CalendarService;
    tasks: TasksService;
  };
}

function formatWibDateTime(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return (
    new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(ms)) + ' WIB'
  );
}

function formatUtcDateOnly(iso: string): string {
  const ms = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T00:00:00Z` : iso);
  if (Number.isNaN(ms)) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'UTC',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  }).format(new Date(ms));
}

function formatCalendarStart(startIso: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(startIso) ? formatUtcDateOnly(startIso) : formatWibDateTime(startIso);
}

function defaultListRangeWib(nowIsoWib: string): { startIso: string; endIso: string } {
  const datePart = nowIsoWib.slice(0, 10);
  const startMs = Date.parse(`${datePart}T00:00:00+07:00`);
  if (Number.isNaN(startMs)) {
    const now = Date.now();
    return {
      startIso: new Date(now).toISOString(),
      endIso: new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString(),
    };
  }
  const endMs = startMs + 7 * 24 * 60 * 60 * 1000 - 1000;
  return {
    startIso: `${datePart}T00:00:00+07:00`,
    endIso: new Date(endMs).toISOString(),
  };
}

async function executeAction(
  action: BotAction,
  nowIsoWib: string,
  calendar: CalendarService,
  tasks: TasksService,
): Promise<string> {
  switch (action.type) {
    case 'clarify':
      return action.question;

    case 'add_schedule': {
      const created = await calendar.createEvent({
        summary: action.title,
        startIso: action.startIso,
        endIso: action.endIso ?? undefined,
        location: action.location ?? undefined,
        description: action.description ?? undefined,
      });
      const locText = action.location ? ` di ${action.location}` : '';
      return `• Sip, jadwal udah masuk Google Calendar: *${created.summary}* (${formatWibDateTime(created.startIso)}${locText})`;
    }

    case 'add_assignment': {
      const title = action.course ? `[${action.course}] ${action.title}` : action.title;
      await tasks.createTask({
        listTitle: 'Tugas Kuliah',
        title,
        notes: action.notes ?? undefined,
        dueIso: action.dueIso ?? undefined,
      });
      if (action.dueIso) {
        try {
          await calendar.createEvent({
            summary: `Deadline: ${title}`,
            startIso: action.dueIso,
            description: action.notes ?? undefined,
          });
          return `• Beres! Tugas kuliah masuk Google Tasks (Tugas Kuliah) & pengingat Google Calendar: *${title}* (deadline ${formatWibDateTime(action.dueIso)})`;
        } catch (error) {
          console.error('[BOT_ERROR]', error);
          return `• Tugas kuliah udah masuk Google Tasks (Tugas Kuliah): *${title}* (deadline ${formatWibDateTime(action.dueIso)}), tapi pengingat Google Calendar lagi gagal ditambahin nih.`;
        }
      }
      return `• Sip, tugas kuliah masuk Google Tasks (Tugas Kuliah): *${title}* (tanpa deadline)`;
    }

    case 'add_todo': {
      const created = await tasks.createTask({
        listTitle: 'To-Do',
        title: action.title,
        notes: action.notes ?? undefined,
        dueIso: action.dueIso ?? undefined,
      });
      const dueText = action.dueIso ? ` (${formatWibDateTime(action.dueIso)})` : '';
      return `• Masuk! To-Do tercatat di Google Tasks (To-Do): *${created.title}*${dueText}`;
    }

    case 'list_items': {
      const sections: string[] = [];
      const fallbackRange = defaultListRangeWib(nowIsoWib);
      const startIso = action.startIso || fallbackRange.startIso;
      const endIso = action.endIso || fallbackRange.endIso;

      if (action.target === 'schedule' || action.target === 'all') {
        const events = await calendar.listEvents(startIso, endIso);
        if (events.length === 0) {
          sections.push('📅 *Jadwal (Google Calendar):*\n  (Masih kosong nih, santai dulu)');
        } else {
          const lines = events.map((ev) => {
            const loc = ev.location ? ` @ ${ev.location}` : '';
            return `  - ${ev.summary} (${formatCalendarStart(ev.startIso)}${loc})`;
          });
          sections.push(`📅 *Jadwal (Google Calendar):*\n${lines.join('\n')}`);
        }
      }

      if (action.target === 'assignment' || action.target === 'todo' || action.target === 'all') {
        const listFilter =
          action.target === 'assignment'
            ? 'Tugas Kuliah'
            : action.target === 'todo'
              ? 'To-Do'
              : undefined;
        const openTasks = await tasks.listOpenTasks(listFilter);
        if (openTasks.length === 0) {
          sections.push('📝 *Daftar Tugas/To-Do (Google Tasks):*\n  (Kosong melompong, aman!)');
        } else {
          const lines = openTasks.map((t) => {
            const due = t.due ? ` — deadline ${formatUtcDateOnly(t.due)}` : '';
            return `  - [${t.listTitle}] ${t.title}${due}`;
          });
          sections.push(`📝 *Daftar Tugas/To-Do (Google Tasks):*\n${lines.join('\n')}`);
        }
      }

      return sections.join('\n\n');
    }

    case 'complete_item': {
      const completed = await tasks.completeTaskByTitle(action.query);
      if (!completed) {
        return `• Hmm, tugas "${action.query}" nggak ketemu di daftar terbuka Google Tasks nih.`;
      }
      return `• Mantap! Selesai di Google Tasks (${completed.listTitle}): *${completed.title}* ✅`;
    }

    case 'update_schedule': {
      const updated = await calendar.updateEventByTitle(
        action.query,
        action.newStartIso,
        action.newEndIso ?? undefined,
      );
      if (!updated) {
        return `• Jadwal "${action.query}" nggak ketemu di Google Calendar nih.`;
      }
      return `• Sip, jadwal udah diperbarui di Google Calendar: *${updated.summary}* (${formatWibDateTime(updated.startIso)})`;
    }

    case 'delete_schedule': {
      const deleted = await calendar.deleteEventByTitle(action.query);
      if (!deleted) {
        return `• Jadwal "${action.query}" nggak ketemu di Google Calendar nih.`;
      }
      return `• Beres, jadwal udah dihapus dari Google Calendar: *${deleted.summary}*`;
    }

    case 'add_note': {
      const created = await tasks.createTask({
        listTitle: 'Catatan',
        title: action.title,
        notes: action.notes ?? undefined,
      });
      return `• Aman, catatan udah masuk ke *Catatan* Google Tasks: *${created.title}* 📝`;
    }

    case 'list_notes': {
      const notes = await tasks.listOpenTasks('Catatan');
      if (notes.length === 0) {
        return '🗒️ *Catatan (Brain Dump):*\n  Belum ada catatan nih, langsung spill aja kalau ada ide atau info penting!';
      }
      const lines = notes.map((n) => (n.notes ? `  - *${n.title}*\n    _${n.notes}_` : `  - ${n.title}`));
      return `🗒️ *Catatan (Brain Dump):*\n${lines.join('\n')}`;
    }
  }
}

/**
 * Orchestrates natural-language parsing, Google Calendar/Tasks mutations, and Indonesian replies.
 */
export async function handleUserMessage(params: HandleUserMessageParams): Promise<string> {
  let actions: BotAction[];
  try {
    actions = await params.deps.parse(params.text, params.nowIsoWib);
  } catch (error) {
    console.error('[BOT_ERROR]', error);
    return 'Waduh, asisten lagi ngadat bentar nih (gangguan AI/kuota). Coba lagi sebentar ya!';
  }

  if (actions.length === 0) {
    return 'Belum nangkep maksudnya nih bos. Spill lebih jelas dong, mau nyatet jadwal, tugas, atau catatan?';
  }

  if (actions.length === 1 && actions[0].type === 'clarify') {
    return actions[0].question;
  }

  const lines: string[] = [];
  for (const action of actions) {
    const startedAt = Date.now();
    if (action.type !== 'clarify') {
      console.log('[GOOGLE_API_START]', { action: action.type });
    }
    try {
      const line = await executeAction(action, params.nowIsoWib, params.deps.calendar, params.deps.tasks);
      lines.push(line);
    } catch (error) {
      console.error('[BOT_ERROR]', error);
      lines.push(`• Waduh, aksi "${action.type}" lagi gagal diproses nih. Coba lagi bentar ya!`);
    } finally {
      if (action.type !== 'clarify') {
        console.log('[GOOGLE_API_DONE]', { action: action.type, durationMs: Date.now() - startedAt });
      }
    }
  }

  return lines.join('\n');
}
