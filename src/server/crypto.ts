import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';
import { argon2id, argon2Verify } from 'hash-wasm';
import { encryptionKeyRaw, getEnv } from './env';

const scryptAsync = promisify(scrypt) as (
  password: string | Buffer,
  salt: string | Buffer,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

// ---------------------------------------------------------------------------
// Chaves de criptografia das respostas e acordos
// ---------------------------------------------------------------------------

let cachedKeys: Buffer[] | null = null;
let warnedLegacyKeyName = false;

function loadKeys(): Buffer[] {
  if (cachedKeys) return cachedKeys;

  const env = getEnv();
  if (!env.FIELD_ENCRYPTION_KEY && env.RESPONSE_ENC_KEY && !warnedLegacyKeyName) {
    warnedLegacyKeyName = true;
    console.warn(
      '[config] RESPONSE_ENC_KEY é um alias depreciado. Use FIELD_ENCRYPTION_KEY.',
    );
  }

  const raw = encryptionKeyRaw();
  const parts = raw
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    throw new Error('FIELD_ENCRYPTION_KEY precisa ter ao menos uma chave de 32 bytes.');
  }

  const keys = parts.map((part, index) => {
    let buf: Buffer;
    if (/^[0-9a-fA-F]{64}$/.test(part)) {
      buf = Buffer.from(part, 'hex');
    } else {
      buf = Buffer.from(part, 'base64');
    }
    if (buf.length !== 32) {
      throw new Error(
        `FIELD_ENCRYPTION_KEY inválida na posição ${index}: esperado 32 bytes (base64 ou hex).`,
      );
    }
    return buf;
  });

  cachedKeys = keys;
  return keys;
}

/** Apenas para testes de rotação. */
export function resetEncryptionKeysCache(): void {
  cachedKeys = null;
}

export function encryptionKeyCount(): number {
  return loadKeys().length;
}

export type EncryptedPayload = { payloadEnc: string; keyVersion: number };

/**
 * AES-256-GCM. Formato: v1.<keyVersion>.<iv>.<tag>.<ciphertext> (base64url).
 * O keyVersion permite rotação sem perder o que já foi respondido.
 */
export function encryptJson(value: unknown): EncryptedPayload {
  const keys = loadKeys();
  const keyVersion = 0; // sempre a chave atual, a primeira da lista
  const key = keys[keyVersion]!;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(value), 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return {
    payloadEnc: [
      'v1',
      String(keyVersion),
      iv.toString('base64url'),
      tag.toString('base64url'),
      ciphertext.toString('base64url'),
    ].join('.'),
    keyVersion,
  };
}

export function decryptJson<T>(payloadEnc: string): T {
  const parts = payloadEnc.split('.');
  if (parts.length !== 5 || parts[0] !== 'v1') {
    throw new Error('Payload criptografado em formato desconhecido');
  }
  const keyVersion = Number(parts[1]);
  const keys = loadKeys();
  const key = keys[keyVersion];
  if (!key) throw new Error(`Versão de chave desconhecida: ${keyVersion}`);

  const iv = Buffer.from(parts[2]!, 'base64url');
  const tag = Buffer.from(parts[3]!, 'base64url');
  const ciphertext = Buffer.from(parts[4]!, 'base64url');

  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  return JSON.parse(plaintext) as T;
}

// ---------------------------------------------------------------------------
// Tokens, códigos e hash
// ---------------------------------------------------------------------------

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** 16 caracteres de um alfabeto de 32 símbolos = 80 bits de entropia. */
export function generateInviteCode(): string {
  const bytes = randomBytes(16);
  let out = '';
  for (let i = 0; i < 16; i++) {
    out += INVITE_ALPHABET[bytes[i]! % INVITE_ALPHABET.length];
  }
  return out;
}

export function normalizeInviteCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function formatInviteCode(code: string): string {
  return code.match(/.{1,4}/g)?.join(' ') ?? code;
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

// ---------------------------------------------------------------------------
// PIN de 6 dígitos
//   - novos hashes: Argon2id (OWASP: m=19 MiB, t=2, p=1)
//   - hashes antigos scrypt continuam válidos e são regravados no próximo login
// ---------------------------------------------------------------------------

const ARGON2ID = {
  parallelism: 1,
  iterations: 2,
  memorySize: 19456,
  hashLength: 32,
} as const;

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;

export function isValidPinFormat(pin: string): boolean {
  return /^\d{6}$/.test(pin);
}

/**
 * Bloqueia PINs triviais: repetidos (000000, 111111) e sequências
 * (123456, 654321, 987654). O PIN é a única credencial, então isso importa.
 */
export function isWeakPin(pin: string): boolean {
  if (!isValidPinFormat(pin)) return true;
  const digits = pin.split('').map(Number);
  const allSame = digits.every((d) => d === digits[0]);
  if (allSame) return true;
  const ascending = digits.every((d, i) => i === 0 || d === digits[i - 1]! + 1);
  const descending = digits.every((d, i) => i === 0 || d === digits[i - 1]! - 1);
  return ascending || descending;
}

export async function hashPin(pin: string): Promise<string> {
  if (!isValidPinFormat(pin)) throw new Error('PIN inválido');
  const salt = new Uint8Array(randomBytes(16));
  return argon2id({
    password: pin.normalize('NFKC'),
    salt,
    outputType: 'encoded',
    ...ARGON2ID,
  });
}

export function pinNeedsRehash(stored: string): boolean {
  return !stored.startsWith('$argon2id$');
}

export async function verifyPin(pin: string, stored: string): Promise<boolean> {
  try {
    const normalized = pin.normalize('NFKC');
    if (stored.startsWith('$argon2id$')) {
      return await argon2Verify({ password: normalized, hash: stored });
    }
    if (stored.startsWith('scrypt$')) {
      return await verifyLegacyScryptPin(normalized, stored);
    }
    return false;
  } catch {
    return false;
  }
}

async function verifyLegacyScryptPin(pin: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 7 || parts[0] !== 'scrypt' || parts[1] !== '1') return false;
  const N = Number(parts[2]);
  const r = Number(parts[3]);
  const p = Number(parts[4]);
  const salt = Buffer.from(parts[5]!, 'base64url');
  const expected = Buffer.from(parts[6]!, 'base64url');
  if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p)) return false;

  const actual = await scryptAsync(pin, salt, expected.length, {
    N,
    r,
    p,
    maxmem: SCRYPT_MAXMEM,
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/**
 * Verificação "dummy" para nivelar tempo de resposta quando o e-mail não existe
 * (evita enumeração de contas por timing).
 */
const DUMMY_HASH_PROMISE = hashPin('739184');
export async function dummyVerify(pin: string): Promise<void> {
  await verifyPin(pin, await DUMMY_HASH_PROMISE);
}
