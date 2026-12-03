/**
 * Sobe o ambiente do E2E: PGlite (Postgres em WASM) via TCP, aplica as
 * migrations, importa o seed e inicia o Next em modo dev na porta 3101.
 *
 * Usado pelo playwright.config.ts (webServer). NÃ£o use em produÃ§Ã£o.
 */
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { Client } from 'pg';

const DB_PORT = 55471;
const APP_PORT = 3101;
const DATABASE_URL = `postgresql://postgres:postgres@127.0.0.1:${DB_PORT}/postgres?sslmode=disable`;
const FIELD_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');

const env = {
  ...process.env,
  NODE_ENV: 'development',
  DATABASE_URL,
  APP_URL: `http://localhost:${APP_PORT}`,
  FIELD_ENCRYPTION_KEY,
  ENFORCE_ORIGIN_CHECK: 'true',
  RUN_SEED_ON_START: 'false',
  RESEND_API_KEY: '',
  VAPID_PUBLIC_KEY: '',
  VAPID_PRIVATE_KEY: '',
};

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, shell: true, stdio: 'inherit' });
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`${command} saiu com cÃ³digo ${code}`)),
    );
    child.on('error', reject);
  });
}

const pglite = await PGlite.create({ dataDir: 'memory://' });
const socketServer = new PGLiteSocketServer({
  db: pglite,
  port: DB_PORT,
  host: '127.0.0.1',
  maxConnections: 20,
});
await socketServer.start();

const migrations = readdirSync('prisma/migrations')
  .filter((name) => /^\d{4}_/.test(name))
  .sort();

const client = new Client({ connectionString: DATABASE_URL });
await client.connect();
for (const name of migrations) {
  const sql = readFileSync(`prisma/migrations/${name}/migration.sql`, 'utf8');
  await client.query(sql.replace(/^\uFEFF/, ''));
}
await client.end();

console.log('[e2e] banco pronto; importando catÃ¡logo...');
await run('npx', ['tsx', 'prisma/seed.ts']);

console.log(`[e2e] iniciando Next em http://localhost:${APP_PORT}`);
const next = spawn('npx', ['next', 'dev', '-p', String(APP_PORT)], {
  env,
  shell: true,
  stdio: 'inherit',
});

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  try {
    if (process.platform === 'win32' && next.pid) {
      spawn('taskkill', ['/pid', String(next.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      next.kill('SIGTERM');
    }
  } catch {
    // ignora
  }
  await socketServer.stop().catch(() => undefined);
  await pglite.close().catch(() => undefined);
}

process.on('SIGTERM', () => {
  void stop().then(() => process.exit(0));
});
process.on('SIGINT', () => {
  void stop().then(() => process.exit(0));
});
process.on('exit', () => {
  void stop();
});

next.on('exit', (code) => {
  void stop().then(() => process.exit(code ?? 1));
});

setInterval(() => {}, 60_000);

