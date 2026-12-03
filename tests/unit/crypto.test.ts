import { createCipheriv, randomBytes, scryptSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { KEY_OLD } from '../helpers/test-env';
import {
  decryptJson,
  encryptJson,
  generateInviteCode,
  hashPin,
  isWeakPin,
  normalizeInviteCode,
  pinNeedsRehash,
  safeEqual,
  sha256,
  verifyPin,
} from '@/server/crypto';

function legacyScryptHash(pin: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(pin, salt, 64, {
    N: 16384,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
  return [
    'scrypt',
    '1',
    '16384',
    '8',
    '1',
    salt.toString('base64url'),
    hash.toString('base64url'),
  ].join('$');
}

function legacyEncrypt(value: unknown, keyVersion = 1): string {
  const key = Buffer.from(KEY_OLD, 'base64');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(value), 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    'v1',
    String(keyVersion),
    iv.toString('base64url'),
    tag.toString('base64url'),
    ciphertext.toString('base64url'),
  ].join('.');
}

describe('criptografia das respostas', () => {
  it('faz roundtrip de objeto', () => {
    const value = { decision: 'WANT', intensity: 'VERY', role: 'A', reality: 'REAL' };
    const encrypted = encryptJson(value);
    expect(encrypted.keyVersion).toBe(0);
    expect(decryptJson(encrypted.payloadEnc)).toEqual(value);
  });

  it('não deixa o conteúdo em claro no payload', () => {
    const encrypted = encryptJson({ decision: 'PASS', segredo: 'nao-pode-vazar' });
    expect(encrypted.payloadEnc).not.toContain('PASS');
    expect(encrypted.payloadEnc).not.toContain('nao-pode-vazar');
  });

  it('usa IV aleatório a cada gravação', () => {
    const a = encryptJson({ decision: 'WANT' });
    const b = encryptJson({ decision: 'WANT' });
    expect(a.payloadEnc).not.toBe(b.payloadEnc);
  });

  it('rejeita ciphertext adulterado', () => {
    const encrypted = encryptJson({ decision: 'WANT' });
    const parts = encrypted.payloadEnc.split('.');
    const tampered = [...parts];
    tampered[4] = Buffer.from('outra coisa').toString('base64url');
    expect(() => decryptJson(tampered.join('.'))).toThrow();
  });

  it('decifra dados antigos usando a chave anterior (rotação)', () => {
    const legacy = legacyEncrypt({ decision: 'MAYBE', reality: 'FANTASY' });
    expect(decryptJson(legacy)).toEqual({ decision: 'MAYBE', reality: 'FANTASY' });
  });

  it('rejeita versão de chave inexistente', () => {
    expect(() => decryptJson(legacyEncrypt({}, 99))).toThrow(/Versão de chave desconhecida/);
  });
});

describe('PIN', () => {
  it('usa Argon2id e gera hash verificável com salt diferente', async () => {
    const a = await hashPin('482913');
    const b = await hashPin('482913');
    expect(a.startsWith('$argon2id$')).toBe(true);
    expect(b.startsWith('$argon2id$')).toBe(true);
    expect(a).not.toBe(b);
    expect(await verifyPin('482913', a)).toBe(true);
    expect(await verifyPin('482913', b)).toBe(true);
    expect(await verifyPin('482914', a)).toBe(false);
    expect(pinNeedsRehash(a)).toBe(false);
  });

  it('aceita hash scrypt antigo e sinaliza rehash', async () => {
    const legacy = legacyScryptHash('482913');
    expect(await verifyPin('482913', legacy)).toBe(true);
    expect(await verifyPin('482914', legacy)).toBe(false);
    expect(pinNeedsRehash(legacy)).toBe(true);
  });

  it('bloqueia PINs triviais', () => {
    for (const weak of ['000000', '111111', '123456', '654321', '987654']) {
      expect(isWeakPin(weak), weak).toBe(true);
    }
    for (const strong of ['482913', '735190', '123457', '098765']) {
      expect(isWeakPin(strong), strong).toBe(false);
    }
  });

  it('rejeita hash corrompido sem lançar', async () => {
    expect(await verifyPin('482913', 'lixo')).toBe(false);
    expect(await verifyPin('482913', '')).toBe(false);
  });
});

describe('tokens e convites', () => {
  it('gera convite de 16 caracteres no alfabeto seguro', () => {
    for (let i = 0; i < 50; i++) {
      const code = generateInviteCode();
      expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{16}$/);
    }
  });

  it('normaliza código digitado com espaços e minúsculas', () => {
    expect(normalizeInviteCode('abcd efgh-jklm npqr')).toBe('ABCDEFGHJKLMNPQR');
  });

  it('hash é determinístico e não reversível', () => {
    expect(sha256('segredo')).toBe(sha256('segredo'));
    expect(sha256('segredo')).not.toBe('segredo');
  });

  it('compara em tempo constante', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});
