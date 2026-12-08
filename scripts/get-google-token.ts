import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { google } from 'googleapis';

const SCOPES = [
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/tasks',
];

const DEFAULT_REDIRECT_URI = 'http://localhost:3000';

function loadLocalEnv(envPath: string = path.resolve(process.cwd(), '.env')): void {
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    const rawValue = line.slice(eqIndex + 1).trim();
    const value = rawValue.replace(/^(['"])(.*)\1$/, '$2');
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

async function waitForCodeViaCallbackOrPrompt(authUrl: string): Promise<string> {
  console.log('\n1. Buka URL berikut di browser dan login dengan akun Google Anda:\n');
  console.log(authUrl);
  console.log('\n2. Setelah menyetujui akses, browser akan redirect ke http://localhost:3000/?code=...');
  console.log('   (Atau tempelkan nilai parameter "code" di terminal ini lalu tekan Enter)\n');

  return new Promise<string>((resolve, reject) => {
    let settled = false;
    const rl = readline.createInterface({ input, output });

    const server = http.createServer((req, res) => {
      if (!req.url) return;
      const url = new URL(req.url, DEFAULT_REDIRECT_URI);
      const code = url.searchParams.get('code');
      const error = url.searchParams.get('error');

      if (error) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(`OAuth dibatalkan/gagal: ${error}`);
        if (!settled) {
          settled = true;
          server.close();
          rl.close();
          reject(new Error(`OAuth error: ${error}`));
        }
        return;
      }

      if (code) {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Berhasil! Anda dapat menutup tab ini dan kembali ke terminal.');
        if (!settled) {
          settled = true;
          server.close();
          rl.close();
          resolve(code);
        }
      } else {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Menunggu kode otorisasi Google...');
      }
    });

    server.on('error', () => {
      // Port 3000 busy: fall back silently to manual prompt below.
    });

    server.listen(3000, '127.0.0.1');

    rl.question('Kode otorisasi (opsional jika tidak otomatis redirect): ')
      .then((answer) => {
        const trimmed = answer.trim();
        if (trimmed && !settled) {
          settled = true;
          server.close();
          rl.close();
          resolve(trimmed);
        }
      })
      .catch(() => {
        // Ignore readline close when server resolves first.
      });
  });
}

async function main(): Promise<void> {
  loadLocalEnv();

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const redirectUri = process.env.GOOGLE_REDIRECT_URI?.trim() || DEFAULT_REDIRECT_URI;

  if (!clientId || !clientSecret) {
    console.error('Error: GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET wajib diisi di file .env lokal.');
    process.exit(1);
  }

  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: SCOPES,
  });

  const code = await waitForCodeViaCallbackOrPrompt(authUrl);
  const { tokens } = await oauth2Client.getToken(code);

  if (!tokens.refresh_token) {
    console.error(
      '\nTidak mendapatkan refresh_token. Pastikan Anda mencabut akses app lama di myaccount.google.com/permissions lalu ulangi dengan prompt consent.',
    );
    process.exit(1);
  }

  console.log('\nBerhasil! Salin nilai berikut ke Environment Variables Vercel:');
  console.log(`GOOGLE_REFRESH_TOKEN=${tokens.refresh_token}\n`);
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Gagal mengambil Google refresh token:', err);
    process.exit(1);
  });
}
