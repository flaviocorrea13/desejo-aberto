/**
 * Ambiente comum dos testes. Não sobe banco: só garante que getEnv() funcione
 * e que a criptografia use chaves determinísticas.
 */

export const KEY_NEW = Buffer.alloc(32, 7).toString('base64');
export const KEY_OLD = Buffer.alloc(32, 9).toString('base64');

process.env.FIELD_ENCRYPTION_KEY = process.env.FIELD_ENCRYPTION_KEY || `${KEY_NEW},${KEY_OLD}`;
process.env.DATABASE_URL =
  process.env.DATABASE_URL ||
  'postgresql://postgres:postgres@127.0.0.1:55433/postgres?sslmode=disable';
process.env.APP_URL = process.env.APP_URL || 'http://localhost:3000';
process.env.ENFORCE_ORIGIN_CHECK = 'false';
process.env.RUN_SEED_ON_START = 'false';
process.env.RESEND_API_KEY = '';
process.env.VAPID_PUBLIC_KEY = '';
process.env.VAPID_PRIVATE_KEY = '';
