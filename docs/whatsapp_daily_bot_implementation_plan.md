# Bot WhatsApp Asisten Harian — Rencana Implementasi

> **Untuk eksekutor agentic:** Gunakan alur implementasi tugas-per-tugas secara berurutan dengan pendekatan TDD. Gunakan kotak centang (`- [ ]`) untuk melacak progres setiap langkah.

**Tujuan:** Membangun bot WhatsApp pribadi berbiaya Rp 0 yang menerima chat bahasa Indonesia bebas pada 1 nomor cadangan melalui WhatsApp Cloud API, memblokir 100% pesan dari nomor lain, dan menyinkronkan tugas kuliah, to-do list, serta jadwal ke Google Calendar dan Google Tasks di Vercel.

**Arsitektur:** Satu Serverless Function TypeScript di Vercel (`api/webhook.ts`) menerima webhook dari Meta, memverifikasi signature HMAC-SHA256 dan whitelist 1 nomor pengirim, mendeduplikasi retry Meta, lalu mem-parsing teks bebas menggunakan Gemini API (`gemini-2.5-flash`) dengan zona waktu `Asia/Jakarta`. Hasil parsing dijalankan oleh orchestrator terhadap Google Calendar API dan Google Tasks API (tanpa database tambahan), lalu balasan singkat dikirim kembali melalui WhatsApp Cloud API.

**Tech Stack:** Node.js 20+, TypeScript, Vercel Serverless Functions (`@vercel/node`), Vitest, `@google/genai`, `googleapis`, Meta WhatsApp Cloud API (REST `fetch` bawaan Node).

**Spesifikasi & PRD:** `whatsapp-daily-bot-design.md` & `whatsapp-daily-bot-prd.md`

## Batasan Global (Global Constraints)

- Budget operasional **Rp 0** tanpa kartu kredit (Vercel Hobby, WhatsApp Cloud API *service conversations*, Gemini API free tier, Google Calendar & Tasks API).
- **Hard whitelist 1 nomor:** Hanya memproses pesan jika `from === ALLOWED_USER_PHONE` (format internasional tanpa `+`, misal `628...`); pesan dari nomor lain wajib diabaikan total (HTTP `200 OK`, nol balasan, nol panggilan Gemini/Google).
- **Zona waktu:** Semua pembacaan tanggal/jam relatif wajib berpatokan pada `Asia/Jakarta` (WIB / UTC+7).
- **Durasi default jadwal:** 1 jam apabila jam selesai tidak disebutkan.
- **Daftar Google Tasks:** Menggunakan 2 nama daftar tetap: `Tugas Kuliah` dan `To-Do` (otomatis dibuat jika belum ada).
- **Bahasa balasan:** Bahasa Indonesia santai, ringkas, dan jelas.
- **Timeout Vercel:** Konfigurasi `maxDuration: 30` di `vercel.json`.

## Fokus Review (Review Focus)

Lima kelas input/kegagalan nyata yang paling mungkin muncul saat dipakai harian dan wajib dikunci oleh pengujian unit/integrasi:

1. **Pesan dari nomor asing atau event status Meta (`delivered`/`read`):** Webhook harus langsung mengembalikan `200 OK` tanpa mengirim balasan dan tanpa memanggil Gemini maupun Google API (diuji di Task 2 & Task 7).
2. **Webhook retry dari Meta dengan `message.id` yang sama:** Bot harus mengenali ID duplikat dan tidak membuat acara Calendar atau item Google Tasks ganda (diuji di Task 2 & Task 7).
3. **Header `X-Hub-Signature-256` tidak valid atau hilang:** Webhook wajib menolak request dengan HTTP `401` sebelum memproses payload (diuji di Task 2 & Task 7).
4. **Input ambigu (jadwal tanpa jam, atau tugas kuliah tanpa deadline):** Jadwal tanpa jam harus memicu pertanyaan klarifikasi singkat (bukan jam acak); tugas kuliah tanpa deadline tetap masuk Google Tasks tanpa membuat event Calendar (diuji di Task 4 & Task 6).
5. **Multi-item dalam 1 pesan atau error/rate-limit API eksternal:** Jika pengguna mengirim 2+ item sekaligus atau salah satu API gagal, orchestrator tidak boleh crash dan harus memberi laporan status yang jelas ke WhatsApp (diuji di Task 6 & Task 7).

## Struktur File Proyek

```text
whatsapp-daily-bot/
├── package.json
├── tsconfig.json
├── vercel.json
├── .env.example
├── README.md
├── api/
│   └── webhook.ts               # Entrypoint Vercel (GET verify + POST webhook)
├── src/
│   ├── config.ts                # Loader & validator environment variables
│   ├── types.ts                 # Kontrak tipe domain & aksi bot
│   ├── whatsapp/
│   │   ├── security.ts          # Verifikasi HMAC Meta + hard whitelist 1 nomor
│   │   ├── dedup.ts             # Deduplikator TTL untuk retry webhook Meta
│   │   └── client.ts            # Pengirim pesan balasan via Meta Graph API
│   ├── ai/
│   │   └── parser.ts            # Parser bahasa alami WIB via Gemini 2.5 Flash
│   ├── google/
│   │   ├── auth.ts              # Factory OAuth2Client Google
│   │   ├── calendar.ts          # CRUD jadwal & deadline di Google Calendar
│   │   └── tasks.ts             # CRUD daftar "Tugas Kuliah" & "To-Do" di Google Tasks
│   └── bot/
│       └── orchestrator.ts      # Router aksi ke Google API & formatter balasan ID
├── scripts/
│   └── get-google-token.ts      # Skrip lokal 1x untuk mengambil GOOGLE_REFRESH_TOKEN
└── tests/
    ├── config.test.ts
    ├── whatsapp/
    │   ├── security.test.ts
    │   ├── dedup.test.ts
    │   └── client.test.ts
    ├── ai/
    │   └── parser.test.ts
    ├── google/
    │   ├── calendar.test.ts
    │   └── tasks.test.ts
    ├── bot/
    │   └── orchestrator.test.ts
    └── api/
        └── webhook.test.ts
```

---

### Task 1: Inisialisasi Proyek, Konfigurasi Env & Tipe Domain

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vercel.json`
- Create: `.env.example`
- Create: `src/types.ts`
- Create: `src/config.ts`
- Test: `tests/config.test.ts`

**Interfaces:**
- Consumes: none
- Produces:
  - `src/config.ts`: `AppConfig`, `loadConfig(env?: NodeJS.ProcessEnv): AppConfig`
  - `src/types.ts`: `IncomingTextMessage`, `BotAction` (discriminated union: `add_schedule`, `add_assignment`, `add_todo`, `list_items`, `complete_item`, `update_schedule`, `delete_schedule`, `clarify`)

- [ ] **Step 1: Siapkan scaffolding proyek (`package.json`, `tsconfig.json`, `vercel.json`, `.env.example`)**

  Tambahkan dependensi `@google/genai`, `googleapis`, serta devDependencies `typescript`, `vitest`, `tsx`, `@types/node`, `@vercel/node`. Atur `vercel.json` dengan `functions: { "api/webhook.ts": { "maxDuration": 30 } }`. Tulis semua 9 variabel lingkungan dari PRD ke `.env.example`.

- [ ] **Step 2: Definisikan kontrak tipe bersama di `src/types.ts`**

  Ekspor `IncomingTextMessage` (`{ messageId: string; from: string; text: string; timestamp: string }`) dan discriminated union `BotAction` untuk semua 8 intent (`add_schedule`, `add_assignment`, `add_todo`, `list_items`, `complete_item`, `update_schedule`, `delete_schedule`, `clarify`) dengan field tanggal ISO ber-offset `+07:00`.

- [ ] **Step 3: Tulis unit test yang gagal untuk `loadConfig` di `tests/config.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config';

describe('loadConfig', () => {
  it('loads all required env vars and normalizes ALLOWED_USER_PHONE without plus sign', () => {
    const cfg = loadConfig({
      ALLOWED_USER_PHONE: '+6287712345678',
      META_VERIFY_TOKEN: 'verify-123',
      META_APP_SECRET: 'secret-123',
      META_ACCESS_TOKEN: 'token-123',
      META_PHONE_NUMBER_ID: '100200300',
      GEMINI_API_KEY: 'gem-123',
      GOOGLE_CLIENT_ID: 'gc-id',
      GOOGLE_CLIENT_SECRET: 'gc-sec',
      GOOGLE_REFRESH_TOKEN: 'gc-ref',
    });
    expect(cfg.allowedUserPhone).toBe('6287712345678');
    expect(cfg.timezone).toBe('Asia/Jakarta');
  });

  it('throws descriptive error when a required env var is missing', () => {
    expect(() => loadConfig({})).toThrow(/ALLOWED_USER_PHONE/);
  });
});
```

- [ ] **Step 4: Jalankan test dan pastikan gagal**

  Run: `npx vitest run tests/config.test.ts`
  Expected: FAIL (`Cannot find module '../src/config'`)

- [ ] **Step 5: Implementasikan `loadConfig(env?: NodeJS.ProcessEnv): AppConfig` di `src/config.ts`**

  Validasi seluruh 9 variabel wajib, hapus karakter non-digit pada `ALLOWED_USER_PHONE`, dan set `timezone: 'Asia/Jakarta'`.

- [ ] **Step 6: Jalankan test dan pastikan lulus**

  Run: `npx vitest run tests/config.test.ts`
  Expected: PASS (2 tests)

- [ ] **Step 7: Commit**

```bash
git add package.json tsconfig.json vercel.json .env.example src/types.ts src/config.ts tests/config.test.ts
git commit -m "chore: scaffold project config and shared domain types"
```

---

### Task 2: Penjaga Keamanan WhatsApp (Signature HMAC, Hard Whitelist & Deduplikasi)

**Files:**
- Create: `src/whatsapp/security.ts`
- Create: `src/whatsapp/dedup.ts`
- Test: `tests/whatsapp/security.test.ts`
- Test: `tests/whatsapp/dedup.test.ts`

**Interfaces:**
- Consumes: `IncomingTextMessage` dari `src/types.ts`
- Produces:
  - `src/whatsapp/security.ts`:
    - `verifyMetaSignature(rawBody: string, signatureHeader: string | undefined, appSecret: string): boolean`
    - `extractAllowedTextMessage(payload: unknown, allowedUserPhone: string): IncomingTextMessage | null`
  - `src/whatsapp/dedup.ts`:
    - `createMessageDeduplicator(ttlMs?: number): { isDuplicate(messageId: string): boolean }`

- [ ] **Step 1: Tulis failing test untuk keamanan & whitelist di `tests/whatsapp/security.test.ts`**

```ts
import crypto from 'node:crypto';
import { describe, it, expect } from 'vitest';
import { verifyMetaSignature, extractAllowedTextMessage } from '../../src/whatsapp/security';

describe('verifyMetaSignature', () => {
  it('returns true for valid sha256 signature and false for missing or tampered signature', () => {
    const body = '{"entry":[]}';
    const secret = 'my-secret';
    const validSig = 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');

    expect(verifyMetaSignature(body, validSig, secret)).toBe(true);
    expect(verifyMetaSignature(body, undefined, secret)).toBe(false);
    expect(verifyMetaSignature(body, 'sha256=deadbeef', secret)).toBe(false);
  });
});

describe('extractAllowedTextMessage', () => {
  const makePayload = (from: string, body = 'besok ada tugas PBO') => ({
    entry: [{ changes: [{ value: { messages: [{ id: 'wamid.1', from, timestamp: '1700000000', type: 'text', text: { body } }] } }] }],
  });

  it('returns IncomingTextMessage when sender matches ALLOWED_USER_PHONE', () => {
    const msg = extractAllowedTextMessage(makePayload('6287712345678'), '6287712345678');
    expect(msg).toEqual({ messageId: 'wamid.1', from: '6287712345678', text: 'besok ada tugas PBO', timestamp: '1700000000' });
  });

  it('returns null for any other sender phone number (anti-hijack guard)', () => {
    expect(extractAllowedTextMessage(makePayload('6281111111111'), '6287712345678')).toBeNull();
  });

  it('returns null for Meta delivery/read status webhooks without messages', () => {
    const statusPayload = { entry: [{ changes: [{ value: { statuses: [{ id: 'wamid.1', status: 'read' }] } }] }] };
    expect(extractAllowedTextMessage(statusPayload, '6287712345678')).toBeNull();
  });
});
```

- [ ] **Step 2: Tulis failing test untuk deduplikasi retry Meta di `tests/whatsapp/dedup.test.ts`**

```ts
import { describe, it, expect, vi } from 'vitest';
import { createMessageDeduplicator } from '../../src/whatsapp/dedup';

describe('createMessageDeduplicator', () => {
  it('flags repeated messageId within TTL and allows again after TTL expires', () => {
    vi.useFakeTimers();
    const dedup = createMessageDeduplicator(60_000);
    expect(dedup.isDuplicate('wamid.abc')).toBe(false);
    expect(dedup.isDuplicate('wamid.abc')).toBe(true);
    vi.advanceTimersByTime(61_000);
    expect(dedup.isDuplicate('wamid.abc')).toBe(false);
    vi.useRealTimers();
  });
});
```

- [ ] **Step 3: Jalankan kedua test dan pastikan gagal**

  Run: `npx vitest run tests/whatsapp/security.test.ts tests/whatsapp/dedup.test.ts`
  Expected: FAIL

- [ ] **Step 4: Implementasikan `src/whatsapp/security.ts` dan `src/whatsapp/dedup.ts`**

  Gunakan `crypto.timingSafeEqual` di `verifyMetaSignature` (cek panjang buffer sebelum membandingkan). Di `extractAllowedTextMessage`, normalisasi nomor pengirim (hanya digit), cocokkan persis dengan `allowedUserPhone`, dan hanya terima `type === 'text'` dengan teks tidak kosong. Di `createMessageDeduplicator`, gunakan `Map<string, number>` dengan pembersihan entri kadaluarsa (default TTL `5 * 60 * 1000` ms).

- [ ] **Step 5: Jalankan test dan pastikan lulus**

  Run: `npx vitest run tests/whatsapp/security.test.ts tests/whatsapp/dedup.test.ts`
  Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/whatsapp/security.ts src/whatsapp/dedup.ts tests/whatsapp/security.test.ts tests/whatsapp/dedup.test.ts
git commit -m "feat: add Meta signature verification, strict phone whitelist, and deduplication"
```

---

### Task 3: Klien Pengirim Pesan WhatsApp Cloud API

**Files:**
- Create: `src/whatsapp/client.ts`
- Test: `tests/whatsapp/client.test.ts`

**Interfaces:**
- Consumes: none
- Produces:
  - `src/whatsapp/client.ts`: `sendWhatsAppText(params: { phoneNumberId: string; accessToken: string; to: string; body: string; fetchImpl?: typeof fetch }): Promise<void>`

- [ ] **Step 1: Tulis failing test di `tests/whatsapp/client.test.ts`**

```ts
import { describe, it, expect, vi } from 'vitest';
import { sendWhatsAppText } from '../../src/whatsapp/client';

describe('sendWhatsAppText', () => {
  it('posts JSON payload to Meta Graph API v21.0 with Bearer token', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => '{}' });
    await sendWhatsAppText({
      phoneNumberId: '100200300',
      accessToken: 'perm-token',
      to: '6287712345678',
      body: 'Tercatat!',
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(mockFetch).toHaveBeenCalledWith(
      'https://graph.facebook.com/v21.0/100200300/messages',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer perm-token', 'Content-Type': 'application/json' }),
      }),
    );
  });

  it('throws on non-2xx response from Meta API', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: false, status: 400, text: async () => 'bad request' });
    await expect(
      sendWhatsAppText({ phoneNumberId: '1', accessToken: 't', to: '628', body: 'hi', fetchImpl: mockFetch as unknown as typeof fetch }),
    ).rejects.toThrow(/400/);
  });
});
```

- [ ] **Step 2: Jalankan test dan pastikan gagal**

  Run: `npx vitest run tests/whatsapp/client.test.ts`
  Expected: FAIL

- [ ] **Step 3: Implementasikan `sendWhatsAppText` di `src/whatsapp/client.ts`**

  Kirim `POST https://graph.facebook.com/v21.0/${phoneNumberId}/messages` dengan body `{ messaging_product: 'whatsapp', to, type: 'text', text: { body } }`.

- [ ] **Step 4: Jalankan test dan pastikan lulus**

  Run: `npx vitest run tests/whatsapp/client.test.ts`
  Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/whatsapp/client.ts tests/whatsapp/client.test.ts
git commit -m "feat: add WhatsApp Cloud API text reply client"
```

---

### Task 4: Parser Bahasa Alami WIB dengan Gemini 2.5 Flash

**Files:**
- Create: `src/ai/parser.ts`
- Test: `tests/ai/parser.test.ts`

**Interfaces:**
- Consumes: `BotAction` dari `src/types.ts`
- Produces:
  - `src/ai/parser.ts`: `parseUserMessage(params: { text: string; nowIsoWib: string; apiKey: string; model?: string; generateJson?: (prompt: string) => Promise<string> }): Promise<BotAction[]>`

- [ ] **Step 1: Tulis failing test di `tests/ai/parser.test.ts`**

```ts
import { describe, it, expect, vi } from 'vitest';
import { parseUserMessage } from '../../src/ai/parser';

describe('parseUserMessage', () => {
  it('parses multi-item Indonesian message into structured BotAction array', async () => {
    const generateJson = vi.fn().mockResolvedValue(
      JSON.stringify({
        actions: [
          { type: 'add_assignment', title: 'Bikin ERD', course: 'PBO', dueIso: '2026-12-10T23:59:00+07:00' },
          { type: 'add_schedule', title: 'Rapat Himpunan', startIso: '2026-12-10T10:00:00+07:00', endIso: '2026-12-10T11:00:00+07:00', location: 'Ruang 203' },
        ],
      }),
    );

    const actions = await parseUserMessage({
      text: 'besok ada tugas PBO bikin ERD kumpul 23.59, terus besok jam 10 rapat himpunan di ruang 203',
      nowIsoWib: '2026-12-09T09:00:00+07:00',
      apiKey: 'test-key',
      generateJson,
    });

    expect(actions).toHaveLength(2);
    expect(actions[0].type).toBe('add_assignment');
    expect(actions[1].type).toBe('add_schedule');
    expect(generateJson.mock.calls[0][0]).toContain('2026-12-09T09:00:00+07:00');
  });

  it('returns clarify action when schedule has no time or JSON is ambiguous', async () => {
    const generateJson = vi.fn().mockResolvedValue(
      JSON.stringify({ actions: [{ type: 'clarify', question: 'Rapat besok mulai jam berapa ya?' }] }),
    );
    const actions = await parseUserMessage({
      text: 'besok ada rapat',
      nowIsoWib: '2026-12-09T09:00:00+07:00',
      apiKey: 'test-key',
      generateJson,
    });
    expect(actions).toEqual([{ type: 'clarify', question: 'Rapat besok mulai jam berapa ya?' }]);
  });
});
```

- [ ] **Step 2: Jalankan test dan pastikan gagal**

  Run: `npx vitest run tests/ai/parser.test.ts`
  Expected: FAIL

- [ ] **Step 3: Implementasikan `parseUserMessage` di `src/ai/parser.ts`**

  Gunakan `@google/genai` dengan model default `gemini-2.5-flash` dan `responseMimeType: 'application/json'`. Suntikkan `nowIsoWib` (`Asia/Jakarta` / `+07:00`) dalam system prompt bersama aturan tegas: durasi default jadwal 1 jam, jadwal tanpa jam menghasilkan `{ type: 'clarify', question }`, tugas kuliah tanpa deadline tetap `add_assignment` dengan `dueIso: null`, dan satu pesan boleh menghasilkan lebih dari satu aksi di array `actions`.

- [ ] **Step 4: Jalankan test dan pastikan lulus**

  Run: `npx vitest run tests/ai/parser.test.ts`
  Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/ai/parser.ts tests/ai/parser.test.ts
git commit -m "feat: add Gemini natural-language parser for Indonesian tasks and schedules"
```

---

### Task 5: Layanan Google OAuth, Google Calendar & Google Tasks

**Files:**
- Create: `src/google/auth.ts`
- Create: `src/google/calendar.ts`
- Create: `src/google/tasks.ts`
- Test: `tests/google/calendar.test.ts`
- Test: `tests/google/tasks.test.ts`

**Interfaces:**
- Consumes: `AppConfig` dari `src/config.ts`
- Produces:
  - `src/google/auth.ts`: `createGoogleAuth(config: Pick<AppConfig, 'googleClientId' | 'googleClientSecret' | 'googleRefreshToken'>): OAuth2Client`
  - `src/google/calendar.ts`: `CalendarService`, `createCalendarService(authOrClient): CalendarService` dengan metode:
    - `createEvent(input: { summary: string; startIso: string; endIso?: string; description?: string; location?: string }): Promise<{ id: string; summary: string; startIso: string }>`
    - `listEvents(timeMinIso: string, timeMaxIso: string): Promise<Array<{ id: string; summary: string; startIso: string; location?: string }>>`
    - `updateEventByTitle(query: string, newStartIso: string, newEndIso?: string): Promise<{ summary: string; startIso: string } | null>`
    - `deleteEventByTitle(query: string): Promise<{ summary: string } | null>`
  - `src/google/tasks.ts`: `TasksService`, `createTasksService(authOrClient): TasksService` dengan metode:
    - `ensureTaskList(listTitle: 'Tugas Kuliah' | 'To-Do'): Promise<string>`
    - `createTask(input: { listTitle: 'Tugas Kuliah' | 'To-Do'; title: string; notes?: string; dueIso?: string | null }): Promise<{ id: string; title: string }>`
    - `listOpenTasks(listTitle?: 'Tugas Kuliah' | 'To-Do'): Promise<Array<{ id: string; listTitle: string; title: string; due?: string | null }>>`
    - `completeTaskByTitle(query: string): Promise<{ title: string; listTitle: string } | null>`

- [ ] **Step 1: Tulis failing test untuk `CalendarService` di `tests/google/calendar.test.ts`**

```ts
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
});
```

- [ ] **Step 2: Tulis failing test untuk `TasksService` di `tests/google/tasks.test.ts`**

```ts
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
});
```

- [ ] **Step 3: Jalankan test dan pastikan gagal**

  Run: `npx vitest run tests/google/calendar.test.ts tests/google/tasks.test.ts`
  Expected: FAIL

- [ ] **Step 4: Implementasikan `src/google/auth.ts`, `src/google/calendar.ts`, dan `src/google/tasks.ts`**

  Gunakan `google.auth.OAuth2` + `setCredentials({ refresh_token })`. Di `calendar.ts`, hitung `+1 jam` (mempertahankan offset `+07:00`) saat `endIso` kosong, dan gunakan `calendarId: 'primary'`. Di `tasks.ts`, cache ID `tasklist` di memori agar tidak bolak-balik list, dan lakukan pencarian case-insensitive substring untuk `completeTaskByTitle`.

- [ ] **Step 5: Jalankan test dan pastikan lulus**

  Run: `npx vitest run tests/google/calendar.test.ts tests/google/tasks.test.ts`
  Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/google/auth.ts src/google/calendar.ts src/google/tasks.ts tests/google/calendar.test.ts tests/google/tasks.test.ts
git commit -m "feat: add Google Calendar and Google Tasks integration services"
```

---

### Task 6: Orchestrator Bot & Formatter Balasan Bahasa Indonesia

**Files:**
- Create: `src/bot/orchestrator.ts`
- Test: `tests/bot/orchestrator.test.ts`

**Interfaces:**
- Consumes: `BotAction` (`src/types.ts`), `parseUserMessage` (`src/ai/parser.ts`), `CalendarService` (`src/google/calendar.ts`), `TasksService` (`src/google/tasks.ts`)
- Produces:
  - `src/bot/orchestrator.ts`: `handleUserMessage(params: { text: string; nowIsoWib: string; deps: { parse: (text: string, nowIsoWib: string) => Promise<BotAction[]>; calendar: CalendarService; tasks: TasksService } }): Promise<string>`

- [ ] **Step 1: Tulis failing test di `tests/bot/orchestrator.test.ts`**

```ts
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
});
```

- [ ] **Step 2: Jalankan test dan pastikan gagal**

  Run: `npx vitest run tests/bot/orchestrator.test.ts`
  Expected: FAIL

- [ ] **Step 3: Implementasikan `handleUserMessage` di `src/bot/orchestrator.ts`**

  Eksekusi seluruh aksi di array `BotAction[]` secara berurutan, gabungkan ringkasan hasil tiap aksi dengan bullet rapi dalam bahasa Indonesia, tangani kasus `clarify` langsung sebagai balasan pertanyaan, dan tangkap error per-aksi / global agar tidak pernah melempar unhandled rejection.

- [ ] **Step 4: Jalankan test dan pastikan lulus**

  Run: `npx vitest run tests/bot/orchestrator.test.ts`
  Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/bot/orchestrator.ts tests/bot/orchestrator.test.ts
git commit -m "feat: add bot orchestrator and Indonesian response formatter"
```

---

### Task 7: Endpoint Webhook Vercel (`api/webhook.ts`) & Integrasi End-to-End

**Files:**
- Create: `api/webhook.ts`
- Test: `tests/api/webhook.test.ts`

**Interfaces:**
- Consumes: `loadConfig` (`src/config.ts`), `verifyMetaSignature` & `extractAllowedTextMessage` (`src/whatsapp/security.ts`), `createMessageDeduplicator` (`src/whatsapp/dedup.ts`), `sendWhatsAppText` (`src/whatsapp/client.ts`), `handleUserMessage` (`src/bot/orchestrator.ts`)
- Produces:
  - `api/webhook.ts`: `createWebhookHandler(deps)` dan `export default handler` (kompatibel `@vercel/node`, dengan `config = { api: { bodyParser: false } }` agar raw body tersedia untuk verifikasi HMAC Meta).

- [ ] **Step 1: Tulis failing integration test di `tests/api/webhook.test.ts`**

```ts
import crypto from 'node:crypto';
import { describe, it, expect, vi } from 'vitest';
import { createWebhookHandler } from '../../api/webhook';

describe('webhook handler', () => {
  it('returns hub.challenge on valid GET verification and 403 on wrong token', async () => {
    const handler = createWebhookHandler({ verifyToken: 'vt-1', appSecret: 'sec', allowedUserPhone: '628123', onMessage: vi.fn(), sendReply: vi.fn() });
    const res = { status: vi.fn().mockReturnThis(), send: vi.fn() };
    await handler({ method: 'GET', query: { 'hub.mode': 'subscribe', 'hub.verify_token': 'vt-1', 'hub.challenge': '9999' } } as any, res as any);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.send).toHaveBeenCalledWith('9999');
  });

  it('returns 401 on invalid signature, silently ignores unauthorized phone, and deduplicates retries', async () => {
    const onMessage = vi.fn().mockResolvedValue('Tercatat!');
    const sendReply = vi.fn().mockResolvedValue(undefined);
    const handler = createWebhookHandler({ verifyToken: 'vt-1', appSecret: 'sec', allowedUserPhone: '628123', onMessage, sendReply });

    const sign = (raw: string) => 'sha256=' + crypto.createHmac('sha256', 'sec').update(raw).digest('hex');
    const strangerRaw = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ id: 'm1', from: '628999', timestamp: '1', type: 'text', text: { body: 'halo' } }] } }] }] });
    const res1 = { status: vi.fn().mockReturnThis(), send: vi.fn() };
    await handler({ method: 'POST', headers: { 'x-hub-signature-256': sign(strangerRaw) }, rawBody: strangerRaw } as any, res1 as any);
    expect(res1.status).toHaveBeenCalledWith(200);
    expect(onMessage).not.toHaveBeenCalled();
    expect(sendReply).not.toHaveBeenCalled();

    const ownerRaw = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ id: 'm2', from: '628123', timestamp: '1', type: 'text', text: { body: 'to do beli pulpen' } }] } }] }] });
    const res2 = { status: vi.fn().mockReturnThis(), send: vi.fn() };
    await handler({ method: 'POST', headers: { 'x-hub-signature-256': sign(ownerRaw) }, rawBody: ownerRaw } as any, res2 as any);
    await handler({ method: 'POST', headers: { 'x-hub-signature-256': sign(ownerRaw) }, rawBody: ownerRaw } as any, res2 as any);
    expect(onMessage).toHaveBeenCalledTimes(1);
    expect(sendReply).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Jalankan test dan pastikan gagal**

  Run: `npx vitest run tests/api/webhook.test.ts`
  Expected: FAIL

- [ ] **Step 3: Implementasikan `api/webhook.ts`**

  Baca raw body dari stream `req` (atau `req.rawBody` untuk test), verifikasi `X-Hub-Signature-256` (return `401` jika gagal), jalankan `extractAllowedTextMessage` dan `isDuplicate` (return `200` tanpa balasan jika ditolak/duplikat), lalu panggil `handleUserMessage` + `sendWhatsAppText` dan akhiri dengan `res.status(200).send('OK')`.

- [ ] **Step 4: Jalankan seluruh suite pengujian dan type-check**

  Run: `npx vitest run && npx tsc --noEmit`
  Expected: Semua test PASS dan 0 TypeScript error.

- [ ] **Step 5: Commit**

```bash
git add api/webhook.ts tests/api/webhook.test.ts
git commit -m "feat: wire Vercel webhook handler with security guards and end-to-end flow"
```

---

### Task 8: Skrip OAuth Lokal & Panduan Setup Gratis di `README.md`

**Files:**
- Create: `scripts/get-google-token.ts`
- Create: `README.md`

**Interfaces:**
- Consumes: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` dari `.env` lokal
- Produces: Output terminal `GOOGLE_REFRESH_TOKEN` untuk disalin ke Environment Variables Vercel.

- [ ] **Step 1: Buat `scripts/get-google-token.ts`**

  Skrip CLI singkat yang membuka URL OAuth Google dengan scope `https://www.googleapis.com/auth/calendar` dan `https://www.googleapis.com/auth/tasks`, `access_type: 'offline'`, `prompt: 'consent'`, lalu menukar `code` menjadi `refresh_token` dan mencetaknya ke terminal.

- [ ] **Step 2: Tulis panduan setup langkah demi langkah Rp 0 di `README.md`**

  Mencakup 5 bagian praktis dalam bahasa Indonesia:
  1. **Meta for Developers:** Buat App tipe *Business* → tambahkan produk *WhatsApp* → daftarkan 1 nomor cadangan (1x OTP SMS/telepon) → buat *System User* di Meta Business Suite untuk *Permanent Token* → salin `META_PHONE_NUMBER_ID`, `META_ACCESS_TOKEN`, `META_APP_SECRET`.
  2. **Google Cloud Console:** Buat project gratis → aktifkan *Google Calendar API* & *Google Tasks API* → buat *OAuth 2.0 Client ID* → ubah status *OAuth Consent Screen* ke **In Production** (agar refresh token tidak kadaluarsa tiap 7 hari) → jalankan `npx tsx scripts/get-google-token.ts`.
  3. **Google AI Studio:** Ambil `GEMINI_API_KEY` gratis.
  4. **Deploy Vercel:** Push ke GitHub → Import ke Vercel (Hobby gratis) → isi 9 Environment Variables → Deploy.
  5. **Hubungkan Webhook Meta:** Masukkan `https://<domain-vercel>/api/webhook` + `META_VERIFY_TOKEN` di dashboard WhatsApp Meta → Subscribe field `messages` → uji kirim pesan dari WA utama dan uji pesan dari nomor lain (pastikan diam total).

- [ ] **Step 3: Verifikasi skrip & build akhir**

  Run: `npx tsc --noEmit && npx vitest run`
  Expected: 0 error, semua test PASS.

- [ ] **Step 4: Commit**

```bash
git add scripts/get-google-token.ts README.md
git commit -m "docs: add Google OAuth helper script and Rp 0 deployment guide"
```
