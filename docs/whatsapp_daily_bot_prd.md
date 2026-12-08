# Product Requirements Document (PRD): Bot WhatsApp Asisten Harian (Budget Rp 0)

**Versi:** 1.0  
**Tanggal:** 9 Desember 2026  
**Status:** Siap Implementasi  
**Referensi Desain:** `whatsapp-daily-bot-design.md`

## 1. Ringkasan Produk

Bot WhatsApp Asisten Harian adalah asisten pribadi berbasis chat WhatsApp dengan biaya operasional **Rp 0** yang dirancang untuk membantu mahasiswa mencatat, mencari, memperbarui, dan menyelesaikan **tugas kuliah**, **to-do list**, serta **jadwal harian** menggunakan bahasa Indonesia santai tanpa format kaku.

Bot berjalan pada **1 nomor cadangan khusus** melalui **WhatsApp Cloud API (Meta)** yang terhubung ke serverless webhook di **Vercel**, memproses teks bebas dengan **Gemini API Free Tier**, dan menjadikan **Google Calendar** serta **Google Tasks** sebagai sumber data tunggal (*single source of truth*) sekaligus penyedia notifikasi pengingat gratis di HP.

## 2. Latar Belakang & Masalah

- **Masalah pencatatan cepat:** Di sela kuliah atau aktivitas kampus, membuka aplikasi kalender atau pengelola tugas terpisah sering terasa lambat sehingga tugas atau jadwal mendadak lupa dicatat.
- **Keterbatasan biaya:** Solusi harus berjalan 24/7 dengan biaya **Rp 0** dan tanpa kartu kredit.
- **Risiko privasi dari pengalaman sebelumnya:** Pada percobaan bot sebelumnya, bot ikut membalas pesan dari orang lain yang menghubungi nomor bot. Sistem baru wajib menjamin **nol balasan ke orang lain**.

## 3. Pengguna & Persona

- **Pengguna Tunggal (Owner):** Mahasiswa (1 nomor WhatsApp utama sebagai *whitelisted user*).
- **Konteks Pemakaian:** Mengirim pesan teks singkat dan bebas dari HP saat di kelas, di jalan, atau di kos/rumah, lalu melihat ringkasan jadwal/tugas baik lewat chat WhatsApp maupun di aplikasi Google Calendar dan Google Tasks.

## 4. Kebutuhan Fungsional (Functional Requirements)

### 4.1 Keamanan & Isolasi Whitelist (Prioritas P0)
- **FR-01 — Verifikasi Webhook Meta:** Endpoint `GET /api/webhook` wajib memvalidasi `hub.mode === "subscribe"` dan `hub.verify_token`, lalu mengembalikan `hub.challenge` dengan HTTP `200`.
- **FR-02 — Validasi Signature Meta:** Setiap request `POST /api/webhook` wajib diverifikasi menggunakan HMAC-SHA256 pada header `X-Hub-Signature-256` dengan `META_APP_SECRET`. Request tanpa signature valid ditolak dengan HTTP `401`.
- **FR-03 — Hard Whitelist 1 Nomor:** Bot hanya memproses pesan jika nomor pengirim (`from`) persis sama dengan `ALLOWED_USER_PHONE` (format E.164 tanpa `+`, misalnya `628xxxxxxxxxx`). Pesan dari nomor lain atau event status (*sent*, *delivered*, *read*) wajib langsung dikembalikan `200 OK` **tanpa balasan apa pun** dan **tanpa memanggil Gemini/Google API**.
- **FR-04 — Deduplikasi Webhook Retry:** Jika Meta mengirim ulang event dengan `message.id` yang sama, bot tidak boleh membuat duplikat acara di Google Calendar atau duplikat tugas di Google Tasks.

### 4.2 Pemahaman Bahasa Alami (Prioritas P0)
- **FR-05 — Input Bahasa Indonesia Bebas:** Pengguna dapat mengetik kalimat bebas tanpa perintah kaku (termasuk singkatan seperti *besok*, *lusa*, *matkul*, *jam 7 malem*, *deadline*).
- **FR-06 — Zona Waktu WIB:** Seluruh interpretasi tanggal dan jam relatif wajib berpatokan pada waktu lokal saat ini di zona waktu `Asia/Jakarta` (UTC+7).
- **FR-07 — Multi-Item dalam Satu Pesan:** Bot mampu menangkap lebih dari satu aksi dalam satu pesan (contoh: 1 tugas kuliah + 1 jadwal rapat dalam satu kalimat).
- **FR-08 — Penanganan Input Ambigu:** Jika jadwal tidak menyebut jam sama sekali, bot tidak menebak jam acak melainkan membalas pertanyaan klarifikasi singkat di WhatsApp. Jika tugas kuliah tidak menyebut deadline, bot tetap menyimpannya ke Google Tasks tanpa membuat acara Calendar.

### 4.3 Manajemen Tugas Kuliah, Jadwal & To-Do List (Prioritas P0)
- **FR-09 — Catat Jadwal (`add_schedule`):** Menyimpan kegiatan bertanggal & berjam ke **Google Calendar**. Jika jam selesai tidak disebut, gunakan durasi default **1 jam**.
- **FR-10 — Catat Tugas Kuliah (`add_assignment`):** Menyimpan tugas ke **Google Tasks** (daftar `Tugas Kuliah`, otomatis dibuat jika belum ada) lengkap dengan mata kuliah & tanggal deadline. Jika deadline memiliki tanggal/jam, buat juga penanda deadline di **Google Calendar** agar HP memberi notifikasi pengingat otomatis.
- **FR-11 — Catat To-Do List (`add_todo`):** Menyimpan item ke **Google Tasks** (daftar `To-Do`, otomatis dibuat jika belum ada) dengan due date opsional.
- **FR-12 — Cek / Tanya Daftar (`list_items`):** Pengguna dapat bertanya dalam bahasa bebas (*"jadwal besok apa?"*, *"minggu ini ada tugas apa aja?"*, *"lihat to-do ku"*) dan bot mengambil data terbaru langsung dari Google Calendar & Google Tasks.
- **FR-13 — Tandai Selesai (`complete_item`):** Pengguna dapat menandai tugas/to-do selesai lewat chat (*"tugas PBO udah beres"*); bot mencocokkan judul tugas yang masih terbuka di Google Tasks dan mengubah statusnya menjadi `completed`.
- **FR-14 — Ubah / Hapus Jadwal (`update_schedule` / `delete_schedule`):** Pengguna dapat menggeser waktu atau membatalkan jadwal yang sudah tercatat di Google Calendar.

### 4.4 Respons & Error Handling (Prioritas P1)
- **FR-15 — Konfirmasi Ringkas:** Setiap aksi sukses dibalas dengan ringkasan singkat dan jelas dalam bahasa Indonesia (judul, tanggal/jam WIB, dan tujuan sinkronisasi: Calendar/Tasks).
- **FR-16 — Fallback Error Ramah:** Jika Gemini API atau Google API mengalami error/kuota habis, bot tidak crash dan mengirim pesan error singkat yang informatif ke pengguna.

## 5. Kebutuhan Non-Fungsional (Non-Functional Requirements)

- **NFR-01 — Biaya Rp 0:** Seluruh stack berjalan pada tier gratis tanpa kartu kredit (Vercel Hobby, WhatsApp Cloud API *service conversations* gratis tanpa batas saat pengguna chat duluan, Gemini API free tier, Google Calendar & Tasks API gratis).
- **NFR-02 — Waktu Respons:** Proses webhook end-to-end (termasuk Gemini Flash + Google API) target selesai dalam **< 8 detik**, dengan `maxDuration` Vercel dikonfigurasi ke **30 detik** untuk ruang aman.
- **NFR-03 — Ketersediaan 24/7 Tanpa Sesi Rapuh:** Tidak menggunakan koneksi WebSocket persistent atau scan QR sehingga tidak rentan putus sesi.
- **NFR-04 — Keamanan Kredensial:** Seluruh API key, token Meta, dan OAuth secret Google disimpan hanya sebagai *Environment Variables* terenkripsi di Vercel dan tidak pernah di-commit ke Git.
- **NFR-05 — Umur Token Panjang:** Token Meta menggunakan *Permanent Token* (System User), dan Google OAuth Consent Screen disetel ke status **"In Production"** (penggunaan pribadi) agar `GOOGLE_REFRESH_TOKEN` tidak kadaluarsa setiap 7 hari.

## 6. Di Luar Cakupan (Out of Scope v1)

- Notifikasi/pengingat proaktif yang dikirim duluan oleh bot WhatsApp.
- Multi-user, autentikasi beberapa akun Google, atau pemakaian di grup WhatsApp.
- Input berupa voice note, gambar, dokumen PDF, atau lokasi.
- Antarmuka web dashboard (pengguna cukup memakai aplikasi Google Calendar & Google Tasks bawaan).

## 7. Kriteria Penerimaan (Acceptance Criteria)

1. Pesan dari nomor asing yang dikirim ke nomor bot menghasilkan **0 balasan** dan **0 panggilan** ke Gemini/Google API.
2. Pesan bebas dari nomor WA utama pengguna berisi 1 tugas kuliah + 1 jadwal berhasil tercatat di Google Tasks (`Tugas Kuliah`) dan Google Calendar dengan jam WIB yang akurat, serta dibalas konfirmasi dalam < 10 detik.
3. Pertanyaan *"minggu ini ada tugas apa aja?"* mengembalikan daftar tugas terbuka yang sesuai dengan isi Google Tasks.
4. Pesan *"tugas [nama] udah selesai"* mengubah status tugas terkait menjadi `completed` di Google Tasks.
5. Pengiriman ulang webhook dengan `message.id` yang sama tidak membuat entri ganda.
6. Seluruh layanan berjalan 24/7 di Vercel dengan biaya Rp 0.

## 8. Prasyarat Layanan Gratis (Environment Variables)

| Variabel | Sumber | Fungsi |
| :--- | :--- | :--- |
| `ALLOWED_USER_PHONE` | Nomor WA utama pengguna (`628...`) | Whitelist tunggal pengirim |
| `META_VERIFY_TOKEN` | String acak buatan sendiri | Verifikasi `GET /api/webhook` |
| `META_APP_SECRET` | Meta Developer App Settings | Validasi `X-Hub-Signature-256` |
| `META_ACCESS_TOKEN` | System User Permanent Token (Meta) | Kirim balasan via WhatsApp Cloud API |
| `META_PHONE_NUMBER_ID` | WhatsApp API Setup di Meta | ID nomor cadangan bot |
| `GEMINI_API_KEY` | Google AI Studio (Free Tier) | Parsing bahasa alami & tanggal WIB |
| `GOOGLE_CLIENT_ID` | Google Cloud OAuth 2.0 | Autentikasi Google Calendar & Tasks |
| `GOOGLE_CLIENT_SECRET` | Google Cloud OAuth 2.0 | Autentikasi Google Calendar & Tasks |
| `GOOGLE_REFRESH_TOKEN` | Skrip lokal 1x (`scripts/get-google-token.ts`) | Akses jangka panjang tanpa login ulang |
