import type { Couple, Invite, Session, User } from '@prisma/client';
import { randomToken, sha256, hashPin, verifyPin, dummyVerify, isWeakPin, pinNeedsRehash } from './crypto';
import { getDb } from './db';
import { recordAudit } from './audit';
import { badRequest, conflict, invalidCredentials, ApiError, unauthorized } from './errors';

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 dias
export const UNLOCK_TTL_MS = 12 * 60 * 60 * 1000; // 12 horas

/**
 * Backoff progressivo do PIN (decisão de produto):
 * 3ª falha -> 1 min, 4ª -> 5 min, 5ª -> 15 min, 6ª+ -> 1 h.
 * O contador não zera ao bloquear; zera apenas em um login/desbloqueio correto.
 */
export function lockDurationForAttempts(attempts: number): number | null {
  if (attempts >= 6) return 60 * 60 * 1000;
  if (attempts === 5) return 15 * 60 * 1000;
  if (attempts === 4) return 5 * 60 * 1000;
  if (attempts === 3) return 60 * 1000;
  return null;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export type SessionWithUser = Session & { user: User };

export type Authenticated = {
  session: Session;
  user: User;
};

// ---------------------------------------------------------------------------
// Sessão
// ---------------------------------------------------------------------------

export async function createSession(
  userId: string,
): Promise<{ token: string; expiresAt: Date; unlockedUntil: Date }> {
  const db = getDb();
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  const unlockedUntil = new Date(Date.now() + UNLOCK_TTL_MS);

  await db.session.create({
    data: {
      userId,
      tokenHash: sha256(token),
      expiresAt,
      unlockedUntil,
    },
  });

  return { token, expiresAt, unlockedUntil };
}

export async function resolveSession(token: string | null): Promise<SessionWithUser | null> {
  if (!token) return null;
  const db = getDb();
  const session = await db.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: true },
  });
  if (!session) return null;
  if (session.revokedAt) return null;
  if (session.expiresAt.getTime() <= Date.now()) return null;
  return session;
}

/**
 * Sessão válida + desbloqueada. Se o PIN expirou (12h), devolve PIN_REQUIRED
 * para a UI mandar o usuário à tela de desbloqueio — nunca dados.
 */
export async function requireAuth(token: string | null): Promise<Authenticated> {
  const session = await resolveSession(token);
  if (!session) {
    throw unauthorized('Sua sessão expirou. Entre novamente.', 'SESSION_REQUIRED');
  }
  if (session.unlockedUntil.getTime() <= Date.now()) {
    throw new ApiError(401, 'PIN_REQUIRED', 'Digite seu PIN para continuar.');
  }

  const db = getDb();
  if (Date.now() - session.lastSeenAt.getTime() > 5 * 60 * 1000) {
    void db.session
      .update({ where: { id: session.id }, data: { lastSeenAt: new Date() } })
      .catch(() => undefined);
  }

  return { session, user: session.user };
}

export async function revokeSession(sessionId: string): Promise<void> {
  const db = getDb();
  await db.session.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

// ---------------------------------------------------------------------------
// Cadastro / login / PIN
// ---------------------------------------------------------------------------

export function assertStrongPin(pin: string): void {
  if (isWeakPin(pin)) {
    throw badRequest(
      'Escolha um PIN de 6 dígitos menos previsível (nada de 000000 ou 123456).',
      { field: 'pin' },
    );
  }
}

export async function registerUser(input: {
  email: string;
  pin: string;
  ageConfirmed: boolean;
  termsAccepted: boolean;
}): Promise<{ user: User; token: string; expiresAt: Date; unlockedUntil: Date }> {
  if (!input.ageConfirmed) {
    throw badRequest('É necessário confirmar que você tem 18 anos ou mais.', {
      field: 'ageConfirmed',
    });
  }
  if (!input.termsAccepted) {
    throw badRequest('É necessário aceitar os termos de uso e a política de privacidade.', {
      field: 'termsAccepted',
    });
  }
  assertStrongPin(input.pin);

  const db = getDb();
  const email = normalizeEmail(input.email);

  const existing = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    // Erro genérico: não confirma se o e-mail já tem conta.
    throw conflict('Não foi possível criar a conta com esses dados.', 'REGISTRATION_FAILED');
  }

  const pinHash = await hashPin(input.pin);
  const now = new Date();

  let user: User;
  try {
    user = await db.user.create({
      data: {
        email,
        pinHash,
        pinUpdatedAt: now,
        ageConfirmedAt: now,
        termsAcceptedAt: now,
      },
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw conflict('Não foi possível criar a conta com esses dados.', 'REGISTRATION_FAILED');
    }
    throw err;
  }

  const session = await createSession(user.id);
  return { user, ...session };
}

export async function loginUser(input: {
  email: string;
  pin: string;
}): Promise<{ user: User; token: string; expiresAt: Date; unlockedUntil: Date }> {
  const db = getDb();
  const email = normalizeEmail(input.email);

  const user = await db.user.findUnique({ where: { email } });

  if (!user) {
    await dummyVerify(input.pin);
    throw invalidCredentials();
  }

  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    throw new ApiError(429, 'PIN_LOCKED', 'Muitas tentativas. Aguarde alguns minutos.', {
      retryAfterSeconds: Math.ceil((user.lockedUntil.getTime() - Date.now()) / 1000),
    });
  }

  const ok = await verifyPin(input.pin, user.pinHash);
  if (!ok) {
    await recordPinFailure(user.id, user.failedPinAttempts);
    throw invalidCredentials();
  }

  if (user.failedPinAttempts > 0 || user.lockedUntil) {
    await db.user.update({
      where: { id: user.id },
      data: { failedPinAttempts: 0, lockedUntil: null },
    });
  }

  await rehashPinIfNeeded(user.id, input.pin, user.pinHash);

  const session = await createSession(user.id);
  await recordAudit(user.id, 'LOGIN');
  return { user, ...session };
}

export async function unlockWithPin(
  token: string | null,
  pin: string,
): Promise<{ unlockedUntil: Date }> {
  const session = await resolveSession(token);
  if (!session) {
    throw unauthorized('Sua sessão expirou. Entre novamente.', 'SESSION_REQUIRED');
  }

  const { user } = session;
  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    throw new ApiError(429, 'PIN_LOCKED', 'Muitas tentativas. Aguarde alguns minutos.', {
      retryAfterSeconds: Math.ceil((user.lockedUntil.getTime() - Date.now()) / 1000),
    });
  }

  const ok = await verifyPin(pin, user.pinHash);
  if (!ok) {
    await recordPinFailure(user.id, user.failedPinAttempts);
    throw new ApiError(401, 'INVALID_PIN', 'PIN incorreto.');
  }

  const db = getDb();
  const unlockedUntil = new Date(Date.now() + UNLOCK_TTL_MS);
  await db.user.update({
    where: { id: user.id },
    data: { failedPinAttempts: 0, lockedUntil: null },
  });
  await db.session.update({ where: { id: session.id }, data: { unlockedUntil } });
  await rehashPinIfNeeded(user.id, pin, user.pinHash);
  return { unlockedUntil };
}

export async function changePin(
  auth: Authenticated,
  input: { currentPin: string; newPin: string },
): Promise<void> {
  const db = getDb();
  const ok = await verifyPin(input.currentPin, auth.user.pinHash);
  if (!ok) throw new ApiError(401, 'INVALID_PIN', 'PIN atual incorreto.');
  assertStrongPin(input.newPin);

  const pinHash = await hashPin(input.newPin);
  await db.$transaction([
    db.user.update({
      where: { id: auth.user.id },
      data: { pinHash, pinUpdatedAt: new Date(), failedPinAttempts: 0, lockedUntil: null },
    }),
    db.session.updateMany({
      where: { userId: auth.user.id, id: { not: auth.session.id } },
      data: { revokedAt: new Date() },
    }),
  ]);
}

async function recordPinFailure(userId: string, currentAttempts: number): Promise<void> {
  const db = getDb();
  const attempts = currentAttempts + 1;
  const lockMs = lockDurationForAttempts(attempts);
  await db.user.update({
    where: { id: userId },
    data: {
      failedPinAttempts: attempts,
      lockedUntil: lockMs ? new Date(Date.now() + lockMs) : null,
    },
  });
  if (lockMs) await recordAudit(userId, 'PIN_LOCKED');
}

/** Migração transparente de scrypt (legado) para Argon2id no próximo login. */
async function rehashPinIfNeeded(
  userId: string,
  pin: string,
  storedHash: string,
): Promise<void> {
  if (!pinNeedsRehash(storedHash)) return;
  const pinHash = await hashPin(pin);
  await getDb().user.update({
    where: { id: userId },
    data: { pinHash, pinUpdatedAt: new Date() },
  });
}

// ---------------------------------------------------------------------------
// Recuperação de PIN por link mágico
// ---------------------------------------------------------------------------

export const MAGIC_LINK_TTL_MS = 20 * 60 * 1000;

export async function createPinResetLink(
  email: string,
): Promise<{ token: string; user: User } | null> {
  const db = getDb();
  const user = await db.user.findUnique({ where: { email: normalizeEmail(email) } });
  if (!user) return null;

  const token = randomToken(32);
  await db.$transaction([
    db.magicLink.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    }),
    db.magicLink.create({
      data: {
        userId: user.id,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + MAGIC_LINK_TTL_MS),
      },
    }),
  ]);

  return { token, user };
}

export async function resetPinWithToken(token: string, newPin: string): Promise<void> {
  assertStrongPin(newPin);
  const db = getDb();

  const link = await db.magicLink.findUnique({ where: { tokenHash: sha256(token) } });
  if (!link || link.usedAt || link.expiresAt.getTime() <= Date.now()) {
    throw badRequest('Este link é inválido ou expirou. Peça um novo.');
  }

  const pinHash = await hashPin(newPin);
  await db.$transaction([
    db.magicLink.update({ where: { id: link.id }, data: { usedAt: new Date() } }),
    db.user.update({
      where: { id: link.userId },
      data: {
        pinHash,
        pinUpdatedAt: new Date(),
        failedPinAttempts: 0,
        lockedUntil: null,
      },
    }),
    db.session.updateMany({
      where: { userId: link.userId },
      data: { revokedAt: new Date() },
    }),
  ]);
}

// ---------------------------------------------------------------------------
// Casal
// ---------------------------------------------------------------------------

export type CoupleWithMembers = Couple & {
  members: Array<Pick<User, 'id' | 'email'>>;
  invites: Invite[];
};

export async function loadCoupleForUser(userId: string): Promise<CoupleWithMembers | null> {
  const db = getDb();
  return db.couple.findFirst({
    where: { members: { some: { id: userId } } },
    include: {
      members: { select: { id: true, email: true } },
      invites: {
        where: { usedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
    },
  });
}

/**
 * Casal utilizável: PENDING (aguardando a segunda pessoa) ou ACTIVE.
 * PENDING pode gerar convite e responder cartas; matches só aparecem quando
 * os dois concluírem a categoria. PAUSED e ENDED bloqueiam tudo.
 */
export async function requireActiveCouple(userId: string): Promise<CoupleWithMembers> {
  const couple = await loadCoupleForUser(userId);
  if (!couple) {
    throw conflict('Você ainda não criou ou entrou em um espaço de casal.', 'NO_COUPLE');
  }
  if (couple.status === 'ENDED') {
    throw conflict('Este espaço de casal foi encerrado.', 'COUPLE_ENDED');
  }
  if (couple.status === 'PAUSED') {
    throw conflict('O espaço está pausado. Retomem quando quiserem.', 'COUPLE_PAUSED');
  }
  return couple;
}

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: string }).code === 'P2002'
  );
}
