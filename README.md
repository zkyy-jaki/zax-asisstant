<div align="center">

# 🤖 Bot WhatsApp Asisten Harian

**Asisten pribadi berbasis WhatsApp (Fonnte Gateway) untuk mengelola jadwal kuliah, tugas, dan to-do list langsung ke Google Calendar & Google Tasks — berjalan 24/7 di Vercel dengan biaya Rp 0.**

[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vercel](https://img.shields.io/badge/Deploy-Vercel%20Serverless-000000?style=flat-square&logo=vercel&logoColor=white)](https://vercel.com/)
[![Gemini](https://img.shields.io/badge/AI-Gemini%202.5%20Flash-4285F4?style=flat-square&logo=google&logoColor=white)](https://aistudio.google.com/)
[![Vitest](https://img.shields.io/badge/Tested%20with-Vitest-6E9F18?style=flat-square&logo=vitest&logoColor=white)](https://vitest.dev/)

</div>

---

## ✨ Fitur Utama

- **🗓️ Manajemen Jadwal Harian (Google Calendar)** — Catat, lihat, ubah, dan hapus agenda kuliah atau rapat dengan durasi default 1 jam.
- **📚 Tugas Kuliah & To-Do List (Google Tasks)** — Pisahkan tugas kuliah ke daftar `Tugas Kuliah` (otomatis ditambah pengingat Calendar jika ada deadline) dan catatan umum ke daftar `To-Do`.
- **🧠 Pemahaman Bahasa Santai (Gemini 2.5 Flash)** — Mengerti bahasa Indonesia sehari-hari (*"besok jam 10 rapat"*, *"lusa kumpul tugas PBO jam 23.59"*, *"tandai tugas ERD selesai"*).
- **🕒 Zona Waktu WIB (`Asia/Jakarta`)** — Seluruh waktu relatif dihitung akurat pada `UTC+7`.
- **💸 Operasional Rp 0** — Memanfaatkan tier gratis **Vercel Hobby**, **Google Calendar/Tasks API**, **Google AI Studio**, dan **Fonnte**.

---

## 🛡️ Arsitektur & Keamanan

```text
WhatsApp User ──▶ Fonnte Gateway ──▶ POST /api/webhook?secret=...
                                            │
                        ┌───────────────────┴───────────────────┐
                        ▼                                       ▼
             [1] Validasi WEBHOOK_SECRET             [2] Hard Whitelist & Anti-Grup
                 (401 jika tidak cocok)                  (abaikan nomor lain & @g.us)
                                                                │
                                                                ▼
                                                     [3] Deduplikasi (TTL 60 detik)
                                                         ${sender}:${timestamp}:${message}
                                                                │
                                                                ▼
                                                     [4] Gemini 2.5 Flash Parser
                                                                │
                                                                ▼
                                                     [5] Google Calendar & Tasks
                                                                │
                                                                ▼
                                                     [6] Balas via Fonnte /send
```

| Lapisan Proteksi | Mekanisme | Perilaku Saat Ditolak |
| :--- | :--- | :--- |
| **Hard Whitelist 1 Nomor** | Hanya memproses pesan jika pengirim persis `ALLOWED_USER_PHONE` (`628...`) | HTTP `200 OK`, **0 balasan**, **0 panggilan AI/Google** |
| **Filter Pesan Grup** | Mengabaikan payload dengan `member` terisi atau `sender` berakhiran `@g.us` | HTTP `200 OK`, diam total |
| **Webhook Secret** | Validasi opsional query `?secret=` terhadap `WEBHOOK_SECRET` (*constant-time*) | HTTP `401 Unauthorized` |
| **Deduplikasi Retry** | Cache kunci `${sender}:${timestamp}:${message}` selama 60 detik | HTTP `200 OK` tanpa proses ulang |

---

## 💬 Contoh Perintah Chat

Kirim pesan langsung dari nomor WhatsApp utama Anda ke nomor bot:

| Kebutuhan | Contoh Pesan |
| :--- | :--- |
| **Tambah Jadwal** | `"besok jam 10 rapat himpunan di ruang 203"` |
| **Tambah Tugas Kuliah** | `"besok ada tugas PBO bikin ERD kumpul 23.59"` |
| **Tambah To-Do** | `"to do beli pulpen dan map sebelum jumat"` |
| **Lihat Agenda / Tugas** | `"jadwal hari ini apa aja?"` atau `"lihat semua tugas"` |
| **Selesaikan Tugas** | `"tugas ERD udah selesai"` |
| **Ubah Jadwal** | `"pindahin rapat himpunan ke jam 14.00"` |
| **Hapus Jadwal** | `"hapus jadwal rapat himpunan"` |

---

##  Panduan Setup 

### 1. Fonnte WhatsApp Gateway

1. Daftar atau masuk ke [Fonnte](https://fonnte.com/).
2. Tambahkan **Device** baru lalu scan QR Code menggunakan WhatsApp di nomor khusus bot *(disarankan nomor cadangan)*.
3. Salin **Token** device dari dashboard Fonnte sebagai `FONNTE_TOKEN`.
4. Siapkan nomor WhatsApp pribadi Anda sebagai `ALLOWED_USER_PHONE` (format `628xxxxxxxxxx` tanpa `+`).
5. *(Opsional)* Buat string acak rahasia untuk `WEBHOOK_SECRET`.

### 2. Google Cloud Console (Calendar & Tasks API)

1. Buka [Google Cloud Console](https://console.cloud.google.com/) dan buat project baru.
2. Aktifkan **Google Calendar API** dan **Google Tasks API** di **APIs & Services → Library**.
3. Atur **OAuth Consent Screen** (*External*, tambahkan email Anda sebagai *Test User*), lalu ubah status publishing ke **In Production** agar `GOOGLE_REFRESH_TOKEN` tidak kadaluarsa setiap 7 hari.
4. Buat **OAuth client ID** (**Web application**) dengan Authorized redirect URI `http://localhost:3000`. Salin `GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET` ke `.env`.
5. Jalankan skrip lokal berikut 1x untuk mengambil refresh token:
   ```bash
   npm install
   npx tsx scripts/get-google-token.ts
   ```
   Salin `GOOGLE_REFRESH_TOKEN` yang muncul di terminal.

### 3. Google AI Studio (Gemini API)

1. Buka [Google AI Studio](https://aistudio.google.com/) → **Create API key**.
2. Simpan nilainya sebagai `GEMINI_API_KEY`.

### 4. Deploy ke Vercel

1. Push repositori ini ke GitHub *(file `.env` otomatis diabaikan oleh `.gitignore`)*.
2. Buka [Vercel](https://vercel.com/) → **Add New Project** → import repositori Anda (plan **Hobby**).
3. Tambahkan Environment Variables sesuai [`.env.example`](.env.example) di **Settings → Environment Variables**:

   | Variable | Wajib | Keterangan |
   | :--- | :---: | :--- |
   | `ALLOWED_USER_PHONE` | ✅ | Nomor WA utama Anda (`628xxxxxxxxxx`) |
   | `FONNTE_TOKEN` | ✅ | Token device dari dashboard Fonnte |
   | `WEBHOOK_SECRET` | ➖ | Secret opsional untuk proteksi `?secret=...` |
   | `GEMINI_API_KEY` | ✅ | API key dari Google AI Studio |
   | `GOOGLE_CLIENT_ID` | ✅ | OAuth Client ID Google |
   | `GOOGLE_CLIENT_SECRET` | ✅ | OAuth Client Secret Google |
   | `GOOGLE_REFRESH_TOKEN` | ✅ | Refresh token hasil `get-google-token.ts` |

4. Klik **Deploy** dan verifikasi endpoint health-check:
   ```http
   GET https://<domain-vercel>/api/webhook
   ```
   Respons sukses:
   ```json
   { "ok": true, "service": "wa-daily-bot-fonnte" }
   ```

### 5. Hubungkan Webhook Fonnte

1. Buka dashboard **Fonnte → Device → Edit / Settings**.
2. Isi **Webhook URL**:
   - **Dengan secret:** `https://<domain-vercel>/api/webhook?secret=<WEBHOOK_SECRET>`
   - **Tanpa secret:** `https://<domain-vercel>/api/webhook`
3. Simpan pengaturan, lalu uji dengan mengirim chat dari nomor `ALLOWED_USER_PHONE` dan dari nomor asing/grup untuk memastikan bot hanya merespons nomor utama.

---

## 📁 Struktur Proyek

```text
├── api/
│   └── webhook.ts          # Entrypoint Vercel Serverless (GET health & POST Fonnte)
├── scripts/
│   └── get-google-token.ts # Helper OAuth 1x untuk mendapatkan GOOGLE_REFRESH_TOKEN
├── src/
│   ├── ai/parser.ts        # Natural-language parser berbasis Gemini 2.5 Flash (WIB)
│   ├── bot/orchestrator.ts # Eksekutor intent ke Google Calendar & Google Tasks
│   ├── google/             # Client OAuth, Calendar API, dan Tasks API
│   ├── whatsapp/
│   │   ├── client.ts       # Pengirim balasan via POST https://api.fonnte.com/send
│   │   ├── dedup.ts        # Deduplikasi retry berbasis TTL 60 detik
│   │   └── security.ts     # Validasi WEBHOOK_SECRET, anti-grup, & whitelist nomor
│   ├── config.ts           # Loader & normalisasi environment variables
│   └── types.ts            # Definisi tipe pesan & BotAction
├── tests/                  # Unit & integration tests (Vitest)
├── .env.example            # Template environment variables
└── vercel.json             # Konfigurasi maxDuration Vercel Function
```

---

## 🧪 Pengembangan Lokal

```bash
npm install        # Install dependensi
npm test           # Jalankan seluruh unit & integration test (Vitest)
npm run typecheck  # Pengecekan tipe TypeScript (tsc --noEmit)
```
