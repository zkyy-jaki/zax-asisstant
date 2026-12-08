# Bot WhatsApp Asisten Harian (Budget Rp 0)

Asisten pribadi berbasis WhatsApp Cloud API untuk mencatat, melihat, memperbarui, dan menyelesaikan **tugas kuliah**, **to-do list**, serta **jadwal harian** dengan bahasa Indonesia santai, disinkronkan langsung ke **Google Calendar** dan **Google Tasks**, dan dijalankan 24/7 di **Vercel** dengan biaya operasional **Rp 0**.

## Fitur Utama & Keamanan

- **Hard Whitelist 1 Nomor:** Hanya memproses pesan teks jika nomor pengirim persis sama dengan `ALLOWED_USER_PHONE` (`628...` tanpa `+`). Nomor lain & status webhook (`sent`/`delivered`/`read`) diabaikan total (HTTP `200 OK`, **0 balasan**, **0 panggilan Gemini/Google**).
- **Verifikasi HMAC Meta:** Setiap `POST /api/webhook` divalidasi memakai `X-Hub-Signature-256` (`401` jika tidak valid).
- **Deduplikasi Retry:** Menjaga `message.id` agar webhook ulang dari Meta tidak membuat duplikat jadwal/tugas.
- **Zona Waktu WIB:** Seluruh tanggal relatif (*besok*, *lusa*, *jam 7 malem*) mengacu ke `Asia/Jakarta` (`UTC+7`).
- **Google Calendar & Tasks:** Jadwal otomatis berdurasi default 1 jam, tugas kuliah masuk daftar `Tugas Kuliah` (+ pengingat Calendar jika ada deadline), dan to-do masuk daftar `To-Do`.

---

## Panduan Setup Gratis (Rp 0)

### 1. Meta for Developers (WhatsApp Cloud API)

1. Buka [Meta for Developers](https://developers.facebook.com/) → **My Apps** → **Create App** → pilih tipe **Business**.
2. Tambahkan produk **WhatsApp** ke app tersebut.
3. Daftarkan **1 nomor cadangan khusus bot** (bukan nomor WA pribadi utama Anda) dan verifikasi 1x OTP via SMS/telepon.
4. Untuk token permanen (tidak expired tiap 24 jam): buka **Meta Business Suite → Business Settings → System Users**, buat System User (Admin), assign app & aset WhatsApp, lalu generate **Permanent Token** dengan permission `whatsapp_business_messaging` dan `whatsapp_business_management`.
5. Catat dari dashboard Meta:
   - `META_PHONE_NUMBER_ID` (dari menu WhatsApp → API Setup)
   - `META_ACCESS_TOKEN` (Permanent Token System User)
   - `META_APP_SECRET` (dari App Settings → Basic)
   - Buat string acak buatan sendiri untuk `META_VERIFY_TOKEN`
   - Isi `ALLOWED_USER_PHONE` dengan nomor WA utama Anda (format `628xxxxxxxxxx` tanpa `+`).

### 2. Google Cloud Console (Calendar & Tasks API)

1. Buka [Google Cloud Console](https://console.cloud.google.com/) dan buat project gratis baru.
2. Aktifkan **Google Calendar API** dan **Google Tasks API** melalui menu **APIs & Services → Library**.
3. Konfigurasi **OAuth Consent Screen** (pilih *External*, tambahkan email Google Anda sebagai *Test User*), lalu ubah status publishing ke **In Production** (penting agar `GOOGLE_REFRESH_TOKEN` tidak kadaluarsa tiap 7 hari).
4. Buka **Credentials → Create Credentials → OAuth client ID** (pilih **Web application**, tambahkan Authorized redirect URI `http://localhost:3000`). Salin `GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET` ke file `.env` lokal (berdasarkan `.env.example`).
5. Jalankan skrip lokal 1x untuk mendapatkan refresh token:
   ```bash
   npm install
   npx tsx scripts/get-google-token.ts
   ```
   Salin `GOOGLE_REFRESH_TOKEN` yang tercetak di terminal.

### 3. Google AI Studio (Gemini API Free Tier)

1. Buka [Google AI Studio](https://aistudio.google.com/) dan buat API Key gratis (`Create API key`).
2. Simpan nilainya sebagai `GEMINI_API_KEY`.

### 4. Deploy ke Vercel (Hobby Gratis)

1. Push repositori ini ke GitHub (pastikan `.env` tidak pernah ter-commit).
2. Buka [Vercel](https://vercel.com/) → **Add New Project** → import repo dari GitHub (plan **Hobby** gratis tanpa kartu kredit).
3. Masukkan seluruh 9 Environment Variables sesuai `.env.example` di **Settings → Environment Variables**.
4. Klik **Deploy** dan catat domain deployment Anda (misalnya `https://bot-wa-harian.vercel.app`).

### 5. Hubungkan Webhook Meta & Uji Coba

1. Kembali ke dashboard **Meta App → WhatsApp → Configuration**.
2. Pada bagian **Webhook**, klik **Edit** lalu masukkan:
   - **Callback URL:** `https://<domain-vercel>/api/webhook`
   - **Verify Token:** nilai `META_VERIFY_TOKEN` yang Anda buat
3. Klik **Verify and Save**, lalu **Subscribe** field **`messages`**.
4. **Uji coba wajib:**
   - Kirim chat dari nomor WA utama Anda (`ALLOWED_USER_PHONE`), misalnya: `"besok ada tugas PBO bikin ERD kumpul 23.59, terus besok jam 10 rapat himpunan di ruang 203"`. Pastikan mendapat balasan konfirmasi dan cek Google Calendar + Google Tasks.
   - Kirim chat dari nomor WA lain ke nomor bot dan pastikan bot **diam total (0 balasan)**.

---

## Perintah Pengembangan Lokal

```bash
npm test       # Menjalankan unit & integration test (Vitest)
npm run typecheck  # Mengecek TypeScript (tsc --noEmit)
```
