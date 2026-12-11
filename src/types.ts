/**
 * Normalized inbound WhatsApp text message accepted by the security guard.
 */
export interface IncomingTextMessage {
  messageId: string;
  from: string;
  text: string;
  timestamp: string;
}

/**
 * Structured intent produced by the natural-language parser (WIB / +07:00).
 */
export type BotAction =
  | {
      type: 'add_schedule';
      title: string;
      startIso: string;
      endIso?: string | null;
      location?: string | null;
      description?: string | null;
    }
  | {
      type: 'add_assignment';
      title: string;
      course?: string | null;
      dueIso?: string | null;
      notes?: string | null;
    }
  | {
      type: 'add_todo';
      title: string;
      dueIso?: string | null;
      notes?: string | null;
    }
  | {
      type: 'list_items';
      target: 'schedule' | 'assignment' | 'todo' | 'all';
      startIso?: string | null;
      endIso?: string | null;
    }
  | {
      type: 'complete_item';
      query: string;
    }
  | {
      type: 'update_schedule';
      query: string;
      newStartIso: string;
      newEndIso?: string | null;
    }
  | {
      type: 'delete_schedule';
      query: string;
    }
  | {
      type: 'add_note';
      title: string;
      notes?: string | null;
    }
  | {
      type: 'list_notes';
    }
  | {
      type: 'clarify';
      question: string;
    };
