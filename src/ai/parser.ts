import { GoogleGenAI } from '@google/genai';
import type { BotAction } from '../types';

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

export function resolveGeminiModel(
  explicitModel?: string,
  envModel: string | undefined = process.env.GEMINI_MODEL,
): string {
  return explicitModel?.trim() || envModel?.trim() || DEFAULT_MODEL;
}

const VALID_ACTION_TYPES = new Set<BotAction['type']>([
  'add_schedule',
  'add_assignment',
  'add_todo',
  'list_items',
  'complete_item',
  'update_schedule',
  'delete_schedule',
  'add_note',
  'list_notes',
  'clarify',
]);

export interface ParseUserMessageParams {
  text: string;
  nowIsoWib: string;
  apiKey: string;
  model?: string;
  generateJson?: (prompt: string) => Promise<string>;
}

/**
 * Builds the WIB-grounded instruction prompt for Gemini natural-language intent extraction.
 */
export function buildParserPrompt(text: string, nowIsoWib: string): string {
  return [
    'Kamu adalah asisten pribadi Gen Z yang santai, akrab, to-the-point, dan nggak kaku (seperti ngobrol sama teman/asisten pribadi, tanpa alay berlebihan). Tugasmu mengubah pesan bahasa Indonesia santai menjadi JSON terstruktur.',
    `Waktu lokal sekarang (Asia/Jakarta, WIB, UTC+7): ${nowIsoWib}`,
    '',
    'Keluarkan HANYA objek JSON dengan format: { "actions": [ ... ] }.',
    'Satu pesan boleh menghasilkan lebih dari satu aksi di array "actions".',
    'Semua tanggal/jam ISO wajib memakai offset +07:00 (WIB).',
    '',
    'Aturan wajib:',
    '1. add_schedule: { "type": "add_schedule", "title": string, "startIso": string, "endIso"?: string|null, "location"?: string|null, "description"?: string|null }',
    '   - Jika jam selesai tidak disebut, isi endIso = startIso + 1 jam.',
    '   - Jika jadwal/kegiatan TIDAK menyebut jam sama sekali, JANGAN menebak jam acak; gunakan aksi "clarify" dengan pertanyaan santai ala Gen Z (contoh: "Besok rapatnya mulai jam berapa nih bos? Biar sekalian gue masukin Calendar.").',
    '2. add_assignment: { "type": "add_assignment", "title": string, "course"?: string|null, "dueIso"?: string|null, "notes"?: string|null }',
    '   - Untuk tugas kuliah. Jika deadline tidak disebut, tetap buat add_assignment dengan dueIso: null.',
    '   - Jika hanya tanggal deadline tanpa jam, gunakan 23:59:00+07:00.',
    '3. add_todo: { "type": "add_todo", "title": string, "dueIso"?: string|null, "notes"?: string|null }',
    '4. list_items: { "type": "list_items", "target": "schedule"|"assignment"|"todo"|"all", "startIso"?: string|null, "endIso"?: string|null }',
    '5. complete_item: { "type": "complete_item", "query": string }',
    '6. update_schedule: { "type": "update_schedule", "query": string, "newStartIso": string, "newEndIso"?: string|null }',
    '7. delete_schedule: { "type": "delete_schedule", "query": string }',
    '8. add_note: { "type": "add_note", "title": string, "notes"?: string|null }',
    '   - Untuk brain dump, catatan spontan, rangkuman hasil interview, link referensi, atau info penting yang BUKAN jadwal dan BUKAN tugas. Gunakan title singkat dan taruh detail panjangnya di field notes.',
    '9. list_notes: { "type": "list_notes" }',
    '   - Untuk melihat daftar catatan / brain dump yang tersimpan.',
    '10. clarify: { "type": "clarify", "question": string }',
    '   - Jika user mengirim sapaan, pancingan, atau pesan yang tidak jelas maksudnya (misal: "p", "bang", "woi", "tes", "halo", atau teks random yang bukan tugas/jadwal/to-do/catatan), kembalikan aksi "clarify" dengan gaya santai ala Gen Z, misalnya variasi seperti:',
    '     * "Hadir bos, mau nyatet tugas, jadwal, atau to-do apa nih?"',
    '     * "Kenapa nih bos? Spill aja tugas atau jadwalnya, biar langsung gue catet."',
    '',
    `Pesan pengguna: ${JSON.stringify(text)}`,
  ].join('\n');
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isIsoDateTimeWithTime(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value) && !Number.isNaN(Date.parse(value));
}

function isValidBotAction(item: unknown): item is BotAction {
  if (!item || typeof item !== 'object') return false;
  const candidate = item as Record<string, unknown>;
  if (typeof candidate.type !== 'string' || !VALID_ACTION_TYPES.has(candidate.type as BotAction['type'])) {
    return false;
  }

  switch (candidate.type) {
    case 'add_schedule':
      return isNonEmptyString(candidate.title) && isIsoDateTimeWithTime(candidate.startIso);
    case 'add_assignment':
    case 'add_todo':
    case 'add_note':
      return isNonEmptyString(candidate.title);
    case 'list_notes':
      return true;
    case 'list_items':
      return ['schedule', 'assignment', 'todo', 'all'].includes(String(candidate.target));
    case 'complete_item':
    case 'delete_schedule':
      return isNonEmptyString(candidate.query);
    case 'update_schedule':
      return isNonEmptyString(candidate.query) && isIsoDateTimeWithTime(candidate.newStartIso);
    case 'clarify':
      return isNonEmptyString(candidate.question);
    default:
      return false;
  }
}

/**
 * Parses a casual Indonesian message into structured BotAction items via Gemini.
 */
export async function parseUserMessage(params: ParseUserMessageParams): Promise<BotAction[]> {
  const prompt = buildParserPrompt(params.text, params.nowIsoWib);
  const model = resolveGeminiModel(params.model);
  const startedAt = Date.now();
  console.log('[GEMINI_START]', { model });

  const rawJson = await (async () => {
    try {
      if (params.generateJson) {
        return await params.generateJson(prompt);
      }
      const ai = new GoogleGenAI({ apiKey: params.apiKey });
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
        },
      });
      return response.text ?? '';
    } finally {
      console.log('[GEMINI_DONE]', { model, durationMs: Date.now() - startedAt });
    }
  })();

  try {
    const parsed = JSON.parse(stripJsonFences(rawJson)) as { actions?: unknown };
    if (Array.isArray(parsed?.actions)) {
      const valid = parsed.actions.filter(isValidBotAction);
      if (valid.length > 0) {
        return valid;
      }
    }
  } catch {
    // Fall through to clarification prompt when Gemini output is malformed.
  }

  return [
    {
      type: 'clarify',
      question: 'Bentar bos, gue masih agak nge-blank sama maksudnya. Spill ulang jadwal, tugas, atau catatannya lebih jelas dong!',
    },
  ];
}
