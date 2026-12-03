import { readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import type { PrismaClient } from '@prisma/client';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { validateSeed } from '@/lib/cards';
import { ApiError } from '@/server/errors';
import { createPinResetLink } from '@/server/auth';
import { getDb } from '@/server/db';
import { sha256 } from '@/server/crypto';
import {
  loginController,
  meController,
  registerController,
  requestPinResetController,
  resetPinController,
  unlockController,
} from '@/server/controllers/auth';
import {
  createCoupleController,
  createInviteController,
  joinCoupleController,
  updateCoupleStatusController,
} from '@/server/controllers/couple';
import {
  deleteResponseController,
  listCardsController,
  putResponseController,
} from '@/server/controllers/cards';
import { getMatchController, listMatchesController } from '@/server/controllers/matches';
import {
  confirmAgreementController,
  getAgreementController,
  updateAgreementStatusController,
  upsertAgreementController,
} from '@/server/controllers/agreements';
import { deleteAccountController } from '@/server/controllers/account';
import { progressController } from '@/server/controllers/progress';
import { pushKeyController } from '@/server/controllers/push';
import { pruneAuditEvents } from '@/server/audit';
import type {
  ControllerResult,
  RequestContext,
} from '@/server/controllers/types';

// ---------------------------------------------------------------------------
// Banco de teste: PGlite servindo protocolo Postgres via TCP para o Prisma.
// Sem Docker, mas com Postgres real (WASM), migrations reais e SQL real.
// ---------------------------------------------------------------------------

let prisma: PrismaClient;
let pglite: PGlite;
let socketServer: PGLiteSocketServer;
let port = 0;

const MIGRATION_SQLS = readdirSync(new URL('../../prisma/migrations', import.meta.url))
  .filter((name) => /^\d{4}_/.test(name))
  .sort()
  .map((name) =>
    readFileSync(
      new URL(`../../prisma/migrations/${name}/migration.sql`, import.meta.url),
      'utf8',
    ).replace(/^\uFEFF/, ''),
  );

const SEED_RAW = JSON.parse(
  readFileSync(new URL('../../seed/cards.seed.json', import.meta.url), 'utf8').replace(
    /^\uFEFF/,
    '',
  ),
) as unknown;

beforeAll(async () => {
  port = 20000 + Math.floor(Math.random() * 20000);
  pglite = await PGlite.create({ dataDir: 'memory://' });
  socketServer = new PGLiteSocketServer({
    db: pglite,
    port,
    host: '127.0.0.1',
    maxConnections: 20,
  });
  await socketServer.start();

  const connectionString = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?sslmode=disable`;
  process.env.DATABASE_URL = connectionString;

  const client = new Client({ connectionString });
  await client.connect();
  for (const sql of MIGRATION_SQLS) {
    await client.query(sql);
  }
  await client.end();

  prisma = getDb();
  const { cards } = validateSeed(SEED_RAW);
  await prisma.card.createMany({
    data: cards.map((card, index) => ({
      id: card.id,
      category: card.cat,
      title: card.titulo,
      text: card.texto,
      roles: card.papeis ?? [],
      order: index,
    })),
  });
});

afterAll(async () => {
  await prisma?.$disconnect().catch(() => undefined);
  await socketServer?.stop().catch(() => undefined);
  await pglite?.close().catch(() => undefined);
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `10.20.${Math.floor(ipCounter / 200)}.${(ipCounter % 200) + 1}`;
}

function ctx(token: string | null, ip = nextIp()): RequestContext {
  return { token, ip };
}

function ok<T>(result: ControllerResult<T>): T {
  if (!result.body.ok) throw new Error(`esperava sucesso, veio ${result.body.error.code}`);
  return result.body.data;
}

async function apiError(fn: () => Promise<unknown>): Promise<ApiError> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error('esperava um ApiError, mas a chamada passou');
}

let emailCounter = 0;
function uniqueEmail(): string {
  emailCounter += 1;
  return `teste-${Date.now().toString(36)}-${emailCounter}@exemplo.local`;
}

type TestUser = { token: string; userId: string; email: string; pin: string };

async function registerUser(pin = '482913'): Promise<TestUser> {
  const email = uniqueEmail();
  const result = await registerController(ctx(null), {
    email,
    pin,
    ageConfirmed: true,
    termsAccepted: true,
  });
  if (!result.session) throw new Error('cadastro não devolveu sessão');
  return { token: result.session.token, userId: ok(result).user.id, email, pin };
}

async function newCouple(): Promise<{
  a: TestUser;
  b: TestUser;
  coupleId: string;
  inviteCode: string;
}> {
  const a = await registerUser();
  const b = await registerUser();
  const created = ok(await createCoupleController(ctx(a.token)));
  const invite = ok(await createInviteController(ctx(a.token)));
  ok(await joinCoupleController(ctx(b.token), { code: invite.code, ageConfirmed: true }));
  return { a, b, coupleId: created.couple.id, inviteCode: invite.code };
}

type Answer = {
  decision: 'WANT' | 'MAYBE' | 'PASS';
  reality: 'FANTASY' | 'REAL' | 'MAYBE_FUTURE';
  role?: 'A' | 'B' | 'EITHER' | null;
  intensity?: 'OPEN' | 'YES' | 'VERY' | null;
};

async function answer(token: string, cardId: string, body: Answer) {
  return putResponseController(ctx(token), cardId, body);
}

async function cardAndCategory(cardId: string) {
  const card = await prisma.card.findUniqueOrThrow({
    where: { id: cardId },
    select: { id: true, category: true },
  });
  const cards = await prisma.card.findMany({
    where: { active: true, category: card.category },
    orderBy: { order: 'asc' },
    select: { id: true },
  });
  return { card, cards };
}

/**
 * Responde todas as outras cartas da categoria com Passo (para os dois) e
 * deixa a carta-alvo por último. A última resposta do par revela a categoria.
 */
async function completeCategoryWith(
  couple: { a: TestUser; b: TestUser },
  cardId: string,
  targetA: Answer,
  targetB: Answer,
) {
  const { card, cards } = await cardAndCategory(cardId);
  const others = cards.filter((c) => c.id !== card.id);

  for (const other of others) {
    ok(await answer(couple.a.token, other.id, { decision: 'PASS', reality: 'FANTASY' }));
  }
  for (const other of others) {
    ok(await answer(couple.b.token, other.id, { decision: 'PASS', reality: 'FANTASY' }));
  }
  ok(await answer(couple.a.token, card.id, targetA));
  ok(await answer(couple.b.token, card.id, targetB));

  return card.category;
}

async function matchedCouple(
  cardId = 'ex-05',
  targetA: Answer = { decision: 'WANT', reality: 'FANTASY', intensity: 'YES' },
  targetB: Answer = { decision: 'WANT', reality: 'FANTASY', intensity: 'VERY' },
) {
  const couple = await newCouple();
  const category = await completeCategoryWith(couple, cardId, targetA, targetB);
  return { ...couple, category };
}

function collectKeys(value: unknown, acc = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, acc);
    return acc;
  }
  if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      acc.add(key);
      collectKeys(item, acc);
    }
  }
  return acc;
}

// ---------------------------------------------------------------------------
// Testes
// ---------------------------------------------------------------------------

describe('integração: schema e seed', () => {
  it('a migration criou as 60 cartas', async () => {
    expect(await prisma.card.count()).toBe(60);
  });

  it('a tabela Response não tem coluna de decisão em claro', async () => {
    const columns = await prisma.$queryRaw<Array<{ column_name: string }>>`
      SELECT column_name::text AS column_name
      FROM information_schema.columns
      WHERE table_name = 'Response'
    `;
    const names = columns.map((c) => c.column_name);
    for (const forbidden of ['decision', 'reality', 'role', 'intensity']) {
      expect(names, forbidden).not.toContain(forbidden);
    }
    expect(names).toContain('payloadEnc');
  });
});

describe('integração: cadastro, login e PIN', () => {
  it('recusa PIN fraco, menor de 18 e termos não aceitos', async () => {
    const weak = await apiError(() =>
      registerController(ctx(null), {
        email: uniqueEmail(),
        pin: '123456',
        ageConfirmed: true,
        termsAccepted: true,
      }),
    );
    expect(weak.code).toBe('BAD_REQUEST');

    const minor = await apiError(() =>
      registerController(ctx(null), {
        email: uniqueEmail(),
        pin: '482913',
        ageConfirmed: false,
        termsAccepted: true,
      }),
    );
    expect(minor.code).toBe('VALIDATION_FAILED');

    const noTerms = await apiError(() =>
      registerController(ctx(null), {
        email: uniqueEmail(),
        pin: '482913',
        ageConfirmed: true,
      }),
    );
    expect(noTerms.code).toBe('VALIDATION_FAILED');

    const noAge = await apiError(() =>
      registerController(ctx(null), {
        email: uniqueEmail(),
        pin: '482913',
        termsAccepted: true,
      }),
    );
    expect(noAge.code).toBe('VALIDATION_FAILED');
  });

  it('não revela se o e-mail já tem conta e registra o aceite dos termos', async () => {
    const user = await registerUser();
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.userId } });
    expect(stored.termsAcceptedAt).not.toBeNull();
    expect(stored.ageConfirmedAt).not.toBeNull();

    const duplicate = await apiError(() =>
      registerController(ctx(null), {
        email: user.email,
        pin: '482913',
        ageConfirmed: true,
        termsAccepted: true,
      }),
    );
    expect(duplicate.code).toBe('REGISTRATION_FAILED');
    expect(duplicate.message.toLowerCase()).not.toContain('já tem conta');
    expect(duplicate.message.toLowerCase()).not.toContain('já existe');
  });

  it('cadastra, entra e exige PIN depois do bloqueio', async () => {
    const user = await registerUser();

    const me = ok(await meController(ctx(user.token)));
    expect(me.email).toBe(user.email);
    expect(me.couple).toBeNull();

    const wrong = await apiError(() =>
      loginController(ctx(null), { email: user.email, pin: '999999' }),
    );
    expect(wrong.code).toBe('INVALID_CREDENTIALS');

    const logged = await loginController(ctx(null), { email: user.email, pin: user.pin });
    expect(logged.session?.token).toBeTruthy();
    const loginToken = logged.session!.token;

    // Simula 12h de app fechado.
    await prisma.session.updateMany({
      where: { userId: user.userId },
      data: { unlockedUntil: new Date(Date.now() - 1000) },
    });

    const locked = await apiError(() => meController(ctx(loginToken)));
    expect(locked.code).toBe('PIN_REQUIRED');
    expect(locked.status).toBe(401);

    const wrongUnlock = await apiError(() =>
      unlockController(ctx(loginToken), { pin: '000009' }),
    );
    expect(wrongUnlock.code).toBe('INVALID_PIN');

    const unlocked = ok(await unlockController(ctx(loginToken), { pin: user.pin }));
    expect(new Date(unlocked.unlockedUntil).getTime()).toBeGreaterThan(Date.now());

    const after = ok(await meController(ctx(loginToken)));
    expect(after.id).toBe(user.userId);
  });
});

describe('integração: convite do casal', () => {
  it('nasce PENDING e vira ACTIVE quando a segunda pessoa entra', async () => {
    const owner = await registerUser();
    const guest = await registerUser();

    const created = ok(await createCoupleController(ctx(owner.token)));
    expect(created.couple.status).toBe('PENDING');
    expect(created.couple.memberCount).toBe(1);

    const invite = ok(await createInviteController(ctx(owner.token)));
    const joined = ok(
      await joinCoupleController(ctx(guest.token), {
        code: invite.code,
        ageConfirmed: true,
      }),
    );
    expect(joined.couple.status).toBe('ACTIVE');
    expect(joined.couple.memberCount).toBe(2);

    const me = ok(await meController(ctx(owner.token)));
    expect(me.couple?.status).toBe('ACTIVE');
  });

  it('cria, usa uma vez e guarda só o hash do código', async () => {
    const couple = await newCouple();

    const meA = ok(await meController(ctx(couple.a.token)));
    expect(meA.couple?.memberCount).toBe(2);
    expect(meA.couple?.isComplete).toBe(true);

    const normalized = couple.inviteCode.replace(/\s/g, '');
    const inviteRow = await prisma.invite.findFirst({
      where: { coupleId: couple.coupleId },
      orderBy: { createdAt: 'desc' },
    });
    expect(inviteRow).toBeTruthy();
    expect(inviteRow!.codeHash).toBe(sha256(normalized));
    expect(inviteRow!.codeHash).not.toContain(normalized);
    expect(inviteRow!.codeLast4).toBe(normalized.slice(-4));

    const intruder = await registerUser();
    const reused = await apiError(() =>
      joinCoupleController(ctx(intruder.token), {
        code: couple.inviteCode,
        ageConfirmed: true,
      }),
    );
    expect(reused.code).toBe('BAD_REQUEST');
  });

  it('regenerar revoga o código anterior', async () => {
    const owner = await registerUser();
    const guest = await registerUser();
    ok(await createCoupleController(ctx(owner.token)));
    const first = ok(await createInviteController(ctx(owner.token)));
    const second = ok(await createInviteController(ctx(owner.token)));

    const old = await apiError(() =>
      joinCoupleController(ctx(guest.token), { code: first.code, ageConfirmed: true }),
    );
    expect(old.code).toBe('BAD_REQUEST');

    const joined = ok(
      await joinCoupleController(ctx(guest.token), { code: second.code, ageConfirmed: true }),
    );
    expect(joined.couple.memberCount).toBe(2);
  });

  it('quem já tem espaço não entra em outro', async () => {
    const couple = await newCouple();
    const other = await newCouple();
    const result = await apiError(() =>
      joinCoupleController(ctx(couple.a.token), { code: other.inviteCode, ageConfirmed: true }),
    );
    expect(result.code).toBe('ALREADY_IN_COUPLE');
  });
});

describe('integração: regra de match', () => {
  it('Passo nunca casa e não vaza para o outro lado', async () => {
    const { a, b } = await newCouple();

    ok(
      await answer(a.token, 'ex-01', {
        decision: 'WANT',
        role: 'A',
        reality: 'FANTASY',
        intensity: 'VERY',
      }),
    );
    ok(await answer(b.token, 'ex-01', { decision: 'PASS', reality: 'FANTASY' }));

    expect(ok(await listMatchesController(ctx(a.token))).items).toHaveLength(0);
    expect(ok(await listMatchesController(ctx(b.token))).items).toHaveLength(0);

    const detail = await apiError(() => getMatchController(ctx(a.token), 'ex-01'));
    expect(detail.code).toBe('NOT_FOUND');

    const cardsForA = ok(await listCardsController(ctx(a.token)));
    expect(cardsForA.items).toHaveLength(60);
    expect(cardsForA.answeredCount).toBe(1);
    const card = cardsForA.items.find((c) => c.id === 'ex-01')!;
    expect(card.myResponse?.decision).toBe('WANT');
    expect(JSON.stringify(cardsForA)).not.toContain('"PASS"');

    const partnerRow = await prisma.response.findFirst({ where: { userId: b.userId } });
    expect(partnerRow).toBeTruthy();
    expect(partnerRow!.payloadEnc.startsWith('v1.')).toBe(true);
    expect(partnerRow!.payloadEnc).not.toContain('PASS');
    expect(partnerRow!.payloadEnc).not.toContain('WANT');
  });

  it('só revela o match quando os dois concluem a categoria', async () => {
    const { a, b, coupleId } = await newCouple();

    const first = ok(
      await answer(a.token, 'ex-01', {
        decision: 'WANT',
        role: 'A',
        reality: 'FANTASY',
        intensity: 'VERY',
      }),
    );
    const second = ok(
      await answer(b.token, 'ex-01', {
        decision: 'MAYBE',
        role: 'B',
        reality: 'MAYBE_FUTURE',
        intensity: null,
      }),
    );
    expect(Object.keys(first)).toEqual(['card']);
    expect(Object.keys(second)).toEqual(['card']);

    // O match existe no servidor, mas a categoria ainda não foi concluída.
    expect(
      await prisma.match.findUnique({
        where: { coupleId_cardId: { coupleId, cardId: 'ex-01' } },
      }),
    ).not.toBeNull();
    expect(ok(await listMatchesController(ctx(a.token))).items).toHaveLength(0);
    expect(ok(await listMatchesController(ctx(b.token))).items).toHaveLength(0);
    expect((await apiError(() => getMatchController(ctx(a.token), 'ex-01'))).code).toBe(
      'NOT_FOUND',
    );
    expect((await apiError(() => getAgreementController(ctx(a.token), 'ex-01'))).code).toBe(
      'NOT_FOUND',
    );

    // A última resposta do par (em outra carta da categoria) revela.
    const { cards } = await cardAndCategory('ex-01');
    for (const other of cards.filter((c) => c.id !== 'ex-01')) {
      ok(await answer(a.token, other.id, { decision: 'PASS', reality: 'FANTASY' }));
      ok(await answer(b.token, other.id, { decision: 'PASS', reality: 'FANTASY' }));
    }

    expect(
      await prisma.categoryReveal.count({ where: { coupleId, category: 'Exibicionismo' } }),
    ).toBe(1);

    const listA = ok(await listMatchesController(ctx(a.token)));
    expect(listA.items.map((i) => i.cardId)).toContain('ex-01');

    const detailA = ok(await getMatchController(ctx(a.token), 'ex-01'));
    expect(detailA.mine).toEqual({ role: 'Usa', reality: 'FANTASY', intensity: 'VERY' });
    expect(detailA.partner).toEqual({
      role: 'Descobre',
      reality: 'MAYBE_FUTURE',
      intensity: null,
    });
    expect(JSON.stringify(detailA)).not.toContain('@');
    const keys = collectKeys(detailA);
    for (const forbidden of ['decision', 'email', 'userId', 'payloadEnc', 'coupleId']) {
      expect(keys.has(forbidden), forbidden).toBe(false);
    }

    const detailB = ok(await getMatchController(ctx(b.token), 'ex-01'));
    expect(detailB.mine.role).toBe('Descobre');
    expect(detailB.partner.role).toBe('Usa');
  });

  it('regras de papel e realidade valem no servidor', async () => {
    const compatible = await matchedCouple(
      'ex-01',
      { decision: 'WANT', role: 'A', reality: 'FANTASY' },
      { decision: 'WANT', role: 'B', reality: 'FANTASY' },
    );
    expect(ok(await listMatchesController(ctx(compatible.a.token))).items).toHaveLength(1);

    const sameRole = await matchedCouple(
      'ex-01',
      { decision: 'WANT', role: 'A', reality: 'FANTASY' },
      { decision: 'WANT', role: 'A', reality: 'FANTASY' },
    );
    expect(ok(await listMatchesController(ctx(sameRole.a.token))).items).toHaveLength(0);

    const realityClash = await matchedCouple(
      'ex-01',
      { decision: 'WANT', role: 'A', reality: 'FANTASY' },
      { decision: 'WANT', role: 'B', reality: 'REAL' },
    );
    expect(ok(await listMatchesController(ctx(realityClash.a.token))).items).toHaveLength(0);

    const pass = await matchedCouple(
      'ex-01',
      { decision: 'WANT', role: 'A', reality: 'FANTASY' },
      { decision: 'PASS', reality: 'FANTASY' },
    );
    expect(ok(await listMatchesController(ctx(pass.a.token))).items).toHaveLength(0);
  });

  it('depois da revelação só Passo é aceito e a categoria não volta a ocultar', async () => {
    const { a, b, coupleId } = await matchedCouple(
      'ex-01',
      { decision: 'WANT', role: 'A', reality: 'FANTASY' },
      { decision: 'WANT', role: 'B', reality: 'FANTASY' },
    );
    expect(ok(await listMatchesController(ctx(a.token))).items).toHaveLength(1);

    // Qualquer tentativa de mudar a resposta sem ser Passo é bloqueada.
    const blocked = await apiError(() =>
      answer(b.token, 'ex-01', { decision: 'WANT', role: 'A', reality: 'REAL' }),
    );
    expect(blocked.code).toBe('CATEGORY_REVEALED');

    const deleteBlocked = await apiError(() =>
      deleteResponseController(ctx(a.token), 'ex-01'),
    );
    expect(deleteBlocked.code).toBe('CATEGORY_REVEALED');

    // Passo é permitido e derruba o match em silêncio.
    ok(await answer(b.token, 'ex-01', { decision: 'PASS', reality: 'FANTASY' }));
    expect(ok(await listMatchesController(ctx(a.token))).items).toHaveLength(0);
    expect(await prisma.match.count({ where: { coupleId } })).toBe(0);

    // Não pode voltar atrás: revelaria a resposta do par.
    const promote = await apiError(() =>
      answer(b.token, 'ex-01', { decision: 'WANT', role: 'B', reality: 'FANTASY' }),
    );
    expect(promote.code).toBe('CATEGORY_REVEALED');

    // A revelação persiste, mesmo sem matches.
    expect(
      await prisma.categoryReveal.count({ where: { coupleId, category: 'Exibicionismo' } }),
    ).toBe(1);
    expect(ok(await listMatchesController(ctx(a.token))).items).toHaveLength(0);
  });

  it('"tanto faz" completa com papel específico e não exibe papel fixo', async () => {
    const { a } = await matchedCouple(
      'ex-03',
      { decision: 'WANT', role: 'EITHER', reality: 'FANTASY' },
      { decision: 'WANT', role: 'B', reality: 'FANTASY' },
    );

    const detail = ok(await getMatchController(ctx(a.token), 'ex-03'));
    expect(detail.mine.role).toBeNull();
    expect(detail.partner.role).toBe('Assiste');
  });

  it('carta simétrica casa sem papel', async () => {
    const { a } = await matchedCouple(
      'ex-05',
      { decision: 'WANT', reality: 'FANTASY' },
      { decision: 'WANT', reality: 'MAYBE_FUTURE' },
    );

    const detail = ok(await getMatchController(ctx(a.token), 'ex-05'));
    expect(detail.card.roles).toBeNull();
    expect(detail.mine.role).toBeNull();
    expect(detail.partner.role).toBeNull();
    expect(detail.mine.reality).toBe('FANTASY');
    expect(detail.partner.reality).toBe('MAYBE_FUTURE');
  });

  it('duas respostas simultâneas convergem (lock de match)', async () => {
    const { a, b, coupleId } = await newCouple();
    await Promise.all([
      answer(a.token, 'ex-05', { decision: 'WANT', reality: 'FANTASY' }),
      answer(b.token, 'ex-05', { decision: 'WANT', reality: 'FANTASY' }),
    ]);

    expect(
      await prisma.match.findUnique({
        where: { coupleId_cardId: { coupleId, cardId: 'ex-05' } },
      }),
    ).not.toBeNull();

    const { cards } = await cardAndCategory('ex-05');
    for (const other of cards.filter((c) => c.id !== 'ex-05')) {
      ok(await answer(a.token, other.id, { decision: 'PASS', reality: 'FANTASY' }));
      ok(await answer(b.token, other.id, { decision: 'PASS', reality: 'FANTASY' }));
    }
    expect(ok(await listMatchesController(ctx(a.token))).items.map((i) => i.cardId)).toContain(
      'ex-05',
    );
  });
});

describe('integração: privacidade da resposta, progresso e auditoria', () => {
  it('PUT devolve o mesmo corpo independentemente do estado do par', async () => {
    const { a, b } = await newCouple();
    const body = { decision: 'WANT' as const, role: 'A' as const, reality: 'FANTASY' as const };

    const normalize = (value: { card: { myResponse: { updatedAt: string } | null } }) => {
      const copy = structuredClone(value);
      if (copy.card.myResponse) copy.card.myResponse.updatedAt = 'fixed';
      return copy;
    };

    const first = ok(await answer(a.token, 'ex-01', body));

    ok(await answer(b.token, 'ex-01', { decision: 'PASS', reality: 'FANTASY' }));
    const afterPass = ok(await answer(a.token, 'ex-01', body));
    expect(normalize(afterPass)).toEqual(normalize(first));

    ok(await answer(b.token, 'ex-01', { decision: 'WANT', role: 'B', reality: 'FANTASY' }));
    const afterMatch = ok(await answer(a.token, 'ex-01', body));
    expect(normalize(afterMatch)).toEqual(normalize(first));

    expect(Object.keys(afterMatch)).toEqual(['card']);
    expect(JSON.stringify(afterMatch)).not.toContain('matchActive');
  });

  it('progresso mostra só o meu e revela o par apenas como "aguardando"', async () => {
    const { a, b } = await newCouple();
    const cards = ok(await listCardsController(ctx(a.token)));
    const exhibition = cards.items.filter((c) => c.category === 'Exibicionismo');
    const agreements = cards.items.filter((c) => c.category === 'Acordos');
    expect(exhibition.length).toBeGreaterThan(0);

    ok(await answer(a.token, exhibition[0]!.id, { decision: 'PASS', reality: 'FANTASY' }));

    let progress = ok(await progressController(ctx(a.token)));
    let category = progress.categories.find((c) => c.category === 'Exibicionismo')!;
    expect(category.answered).toBe(1);
    expect(category.myCompleted).toBe(false);
    expect(category.revealed).toBe(false);
    expect(category.peerStatus).toBe('unknown');

    // Par conclui a categoria inteira, mas eu ainda não: nada é revelado.
    for (const card of exhibition) {
      ok(await answer(b.token, card.id, { decision: 'PASS', reality: 'FANTASY' }));
    }
    progress = ok(await progressController(ctx(a.token)));
    category = progress.categories.find((c) => c.category === 'Exibicionismo')!;
    expect(category.peerStatus).toBe('unknown');
    expect(JSON.stringify(progress)).not.toContain(b.email);

    // Eu concluo: agora vejo "concluída".
    for (const card of exhibition.slice(1)) {
      ok(await answer(a.token, card.id, { decision: 'PASS', reality: 'FANTASY' }));
    }
    progress = ok(await progressController(ctx(a.token)));
    category = progress.categories.find((c) => c.category === 'Exibicionismo')!;
    expect(category.myCompleted).toBe(true);
    expect(category.revealed).toBe(true);
    expect(category.peerStatus).toBe('complete');

    // Eu concluo Acordos, o par não: "aguardando".
    for (const card of agreements) {
      ok(await answer(a.token, card.id, { decision: 'PASS', reality: 'FANTASY' }));
    }
    progress = ok(await progressController(ctx(a.token)));
    category = progress.categories.find((c) => c.category === 'Acordos')!;
    expect(category.revealed).toBe(false);
    expect(category.peerStatus).toBe('waiting');
    expect(progress.total.answered).toBe(exhibition.length + agreements.length);
  });

  it('auditoria guarda só eventos permitidos, sem cardId/decisão/IP, e expira em 90 dias', async () => {
    const { a, b } = await newCouple();

    const inviter = await prisma.auditEvent.findMany({ where: { userId: a.userId } });
    expect(inviter.map((e) => e.type)).toContain('INVITE_CREATED');
    const joiner = await prisma.auditEvent.findMany({ where: { userId: b.userId } });
    expect(joiner.map((e) => e.type)).toContain('PARTNER_JOINED');

    ok(await loginController(ctx(null), { email: a.email, pin: a.pin }));
    const afterLogin = await prisma.auditEvent.findMany({ where: { userId: a.userId } });
    expect(afterLogin.map((e) => e.type)).toContain('LOGIN');

    const columns = await prisma.$queryRaw<Array<{ column_name: string }>>`
      SELECT column_name::text AS column_name
      FROM information_schema.columns
      WHERE table_name = 'AuditEvent'
    `;
    expect(columns.map((c) => c.column_name).sort()).toEqual(
      ['createdAt', 'id', 'type', 'userId'].sort(),
    );

    const old = await prisma.auditEvent.create({
      data: {
        userId: a.userId,
        type: 'LOGIN',
        createdAt: new Date(Date.now() - 100 * 24 * 60 * 60 * 1000),
      },
    });
    await pruneAuditEvents();
    expect(await prisma.auditEvent.findUnique({ where: { id: old.id } })).toBeNull();
  });

  it('rate limit na geração de convites', async () => {
    const owner = await registerUser();
    ok(await createCoupleController(ctx(owner.token)));

    for (let i = 0; i < 10; i++) {
      ok(await createInviteController(ctx(owner.token)));
    }
    const blocked = await apiError(() => createInviteController(ctx(owner.token)));
    expect(blocked.code).toBe('RATE_LIMITED');
    expect(blocked.status).toBe(429);
  });

  it('exige 18+ também no aceite do convite', async () => {
    const owner = await registerUser();
    const guest = await registerUser();
    ok(await createCoupleController(ctx(owner.token)));
    const invite = ok(await createInviteController(ctx(owner.token)));

    const noAge = await apiError(() =>
      joinCoupleController(ctx(guest.token), { code: invite.code }),
    );
    expect(noAge.code).toBe('VALIDATION_FAILED');

    const falseAge = await apiError(() =>
      joinCoupleController(ctx(guest.token), { code: invite.code, ageConfirmed: false }),
    );
    expect(falseAge.code).toBe('VALIDATION_FAILED');

    const joined = ok(
      await joinCoupleController(ctx(guest.token), {
        code: invite.code,
        ageConfirmed: true,
      }),
    );
    expect(joined.couple.memberCount).toBe(2);
  });
});

describe('integração: acordo do casal', () => {
  it('cria cifrado, exige confirmação dos dois e volta a rascunho ao editar', async () => {
    const { a, b } = await matchedCouple('ex-05');

    const general = ok(
      await upsertAgreementController(ctx(a.token), null, {
        limits: 'sem fotos',
        rules: 'avisar antes',
        protectionHealth: 'preservativo sempre',
        safeword: 'girassol',
        safewordGesture: 'mão aberta',
        aftercare: 'banho junto',
      }),
    );
    expect(general.agreement.scope).toBe('general');
    expect(general.agreement.status).toBe('DRAFT');
    expect(general.agreement.limits).toBe('sem fotos');
    expect(general.agreement.protectionHealth).toBe('preservativo sempre');
    expect(general.agreement.myConfirmed).toBe(false);
    expect(general.agreement.partnerConfirmed).toBe(false);

    // Cifrado em repouso: nada do texto aparece na coluna.
    const raw = await prisma.$queryRaw<Array<{ contentEnc: string }>>`
      SELECT "contentEnc" FROM "Agreement" WHERE "id" = ${general.agreement.id}
    `;
    expect(raw[0]!.contentEnc.startsWith('v1.')).toBe(true);
    expect(raw[0]!.contentEnc).not.toContain('sem fotos');
    expect(raw[0]!.contentEnc).not.toContain('girassol');

    const read = ok(await getAgreementController(ctx(b.token), null));
    expect(read.agreement?.safeword).toBe('girassol');
    expect(read.agreement?.partnerConfirmed).toBe(false);

    const confirmA = ok(
      await confirmAgreementController(ctx(a.token), general.agreement.id),
    );
    expect(confirmA.agreement.status).toBe('DRAFT');
    expect(confirmA.agreement.myConfirmed).toBe(true);
    expect(confirmA.agreement.partnerConfirmed).toBe(false);

    const confirmB = ok(
      await confirmAgreementController(ctx(b.token), general.agreement.id),
    );
    expect(confirmB.agreement.status).toBe('CONFIRMED');
    expect(confirmB.agreement.myConfirmed).toBe(true);
    expect(confirmB.agreement.partnerConfirmed).toBe(true);

    // Editar o texto invalida as confirmações e volta para DRAFT.
    const edited = ok(
      await upsertAgreementController(ctx(a.token), null, {
        limits: 'sem fotos e sem vídeos',
        rules: 'avisar antes',
        protectionHealth: 'preservativo sempre',
        safeword: 'girassol',
        safewordGesture: 'mão aberta',
        aftercare: 'banho junto',
      }),
    );
    expect(edited.agreement.status).toBe('DRAFT');
    expect(edited.agreement.myConfirmed).toBe(false);
    expect(edited.agreement.partnerConfirmed).toBe(false);
    expect(edited.agreement.limits).toContain('sem vídeos');
  });

  it('pausa, retoma e encerra, preservando o status de confirmação', async () => {
    const { a, b } = await matchedCouple('ex-05');

    const created = ok(
      await upsertAgreementController(ctx(a.token), null, {
        limits: '',
        rules: '',
        protectionHealth: '',
        safeword: 'girassol',
        safewordGesture: '',
        aftercare: '',
      }),
    );
    ok(await confirmAgreementController(ctx(a.token), created.agreement.id));
    const confirmed = ok(
      await confirmAgreementController(ctx(b.token), created.agreement.id),
    );
    expect(confirmed.agreement.status).toBe('CONFIRMED');

    const paused = ok(
      await updateAgreementStatusController(ctx(a.token), created.agreement.id, {
        action: 'pause',
      }),
    );
    expect(paused.agreement.status).toBe('PAUSED');

    const confirmPaused = await apiError(() =>
      confirmAgreementController(ctx(a.token), created.agreement.id),
    );
    expect(confirmPaused.code).toBe('AGREEMENT_PAUSED');

    const resumed = ok(
      await updateAgreementStatusController(ctx(b.token), created.agreement.id, {
        action: 'resume',
      }),
    );
    expect(resumed.agreement.status).toBe('CONFIRMED');

    const ended = ok(
      await updateAgreementStatusController(ctx(a.token), created.agreement.id, {
        action: 'end',
      }),
    );
    expect(ended.agreement.status).toBe('ENDED');

    const editEnded = await apiError(() =>
      upsertAgreementController(ctx(a.token), null, {
        limits: 'x',
        rules: '',
        protectionHealth: '',
        safeword: '',
        safewordGesture: '',
        aftercare: '',
      }),
    );
    expect(editEnded.code).toBe('AGREEMENT_ENDED');
  });

  it('separa acordo geral e acordo por carta e isola casais', async () => {
    const { a, b } = await matchedCouple('ex-05');

    const forCard = ok(
      await upsertAgreementController(ctx(b.token), 'ex-05', {
        limits: 'só em casa',
        rules: '',
        protectionHealth: '',
        safeword: 'girassol',
        safewordGesture: '',
        aftercare: '',
      }),
    );
    expect(forCard.agreement.scope).toBe('card');
    expect(forCard.agreement.cardId).toBe('ex-05');

    const general = ok(await getAgreementController(ctx(a.token), null));
    expect(general.agreement).toBeNull();

    const other = await matchedCouple('ex-05');
    const foreign = await apiError(() =>
      updateAgreementStatusController(ctx(other.a.token), forCard.agreement.id, {
        action: 'pause',
      }),
    );
    expect(foreign.code).toBe('NOT_FOUND');

    // Acordo vinculado a carta que não é match deste casal.
    const notMatch = await apiError(() => getAgreementController(ctx(other.a.token), 'ex-01'));
    expect(notMatch.code).toBe('NOT_FOUND');
  });

  it('acordo de carta some quando o match some', async () => {
    const { a, b, coupleId } = await matchedCouple('ex-05');
    ok(
      await upsertAgreementController(ctx(a.token), 'ex-05', {
        limits: 'x',
        rules: '',
        protectionHealth: '',
        safeword: '',
        safewordGesture: '',
        aftercare: '',
      }),
    );
    ok(await answer(b.token, 'ex-05', { decision: 'PASS', reality: 'FANTASY' }));

    const gone = await apiError(() => getAgreementController(ctx(a.token), 'ex-05'));
    expect(gone.code).toBe('NOT_FOUND');
    expect(await prisma.agreement.count({ where: { coupleId } })).toBe(0);
  });
});

describe('integração: apagar tudo (LGPD)', () => {
  it('remove meus dados e os compartilhados, mantém a conta do par e encerra o casal', async () => {
    const { a, b, coupleId } = await matchedCouple('ex-05');
    ok(
      await upsertAgreementController(ctx(a.token), 'ex-05', {
        limits: 'x',
        rules: '',
        protectionHealth: '',
        safeword: '',
        safewordGesture: '',
        aftercare: '',
      }),
    );

    const wrong = await apiError(() =>
      deleteAccountController(ctx(a.token), { confirm: 'apagar' }),
    );
    expect(wrong.code).toBe('VALIDATION_FAILED');

    ok(await deleteAccountController(ctx(a.token), { confirm: 'APAGAR' }));

    const dead = await apiError(() => meController(ctx(a.token)));
    expect(dead.code).toBe('SESSION_REQUIRED');

    const partner = ok(await meController(ctx(b.token)));
    expect(partner.email).toBe(b.email);
    expect(partner.couple?.status).toBe('ENDED');
    expect(partner.couple?.memberCount).toBe(1);
    expect(partner.couple?.isComplete).toBe(false);

    const couple = await prisma.couple.findUnique({ where: { id: coupleId } });
    expect(couple?.status).toBe('ENDED');
    expect(await prisma.match.count({ where: { coupleId } })).toBe(0);
    expect(await prisma.agreement.count({ where: { coupleId } })).toBe(0);
    expect(await prisma.invite.count({ where: { coupleId } })).toBe(0);

    // Respostas do usuário apagado somem; as do par continuam.
    expect(await prisma.response.count({ where: { userId: a.userId } })).toBe(0);
    expect(await prisma.response.count({ where: { userId: b.userId } })).toBeGreaterThan(0);

    const partnerCards = await apiError(() => listCardsController(ctx(b.token)));
    expect(partnerCards.code).toBe('COUPLE_ENDED');
  });
});

describe('integração: limites de tentativa', () => {
  it('bloqueia login progressivamente após 3 PINs errados', async () => {
    const user = await registerUser();
    const ip = nextIp();

    for (let i = 0; i < 3; i++) {
      const attempt = await apiError(() =>
        loginController({ token: null, ip }, { email: user.email, pin: '000009' }),
      );
      expect(attempt.code).toBe('INVALID_CREDENTIALS');
    }

    const locked = await apiError(() =>
      loginController({ token: null, ip }, { email: user.email, pin: user.pin }),
    );
    expect(locked.code).toBe('PIN_LOCKED');
    expect(locked.status).toBe(429);
  });

  it('bloqueia desbloqueio progressivamente após 3 PINs errados', async () => {
    const user = await registerUser();
    const ip = nextIp();

    for (let i = 0; i < 3; i++) {
      const attempt = await apiError(() =>
        unlockController({ token: user.token, ip }, { pin: '000009' }),
      );
      expect(attempt.code).toBe('INVALID_PIN');
    }

    const locked = await apiError(() =>
      unlockController({ token: user.token, ip }, { pin: user.pin }),
    );
    expect(locked.code).toBe('PIN_LOCKED');
  });

  it('regrava o hash scrypt antigo como Argon2id no login seguinte', async () => {
    const { scryptSync, randomBytes } = await import('node:crypto');
    const user = await registerUser();
    const salt = randomBytes(16);
    const hash = scryptSync(user.pin, salt, 64, {
      N: 16384,
      r: 8,
      p: 1,
      maxmem: 64 * 1024 * 1024,
    });
    const legacy = [
      'scrypt',
      '1',
      '16384',
      '8',
      '1',
      salt.toString('base64url'),
      hash.toString('base64url'),
    ].join('$');

    await prisma.user.update({ where: { id: user.userId }, data: { pinHash: legacy } });

    const logged = await loginController(ctx(null), { email: user.email, pin: user.pin });
    expect(logged.session?.token).toBeTruthy();

    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.userId } });
    expect(after.pinHash.startsWith('$argon2id$')).toBe(true);
  });
});

describe('integração: recuperação de PIN por link mágico', () => {
  it('redefine o PIN, revoga sessões e invalida o link', async () => {
    const user = await registerUser();
    const link = await createPinResetLink(user.email);
    expect(link).toBeTruthy();

    const result = ok(
      await resetPinController(ctx(null), { token: link!.token, pin: '705213' }),
    );
    expect(result.reset).toBe(true);

    const oldSession = await apiError(() => meController(ctx(user.token)));
    expect(oldSession.code).toBe('SESSION_REQUIRED');

    const oldPin = await apiError(() =>
      loginController(ctx(null), { email: user.email, pin: user.pin }),
    );
    expect(oldPin.code).toBe('INVALID_CREDENTIALS');

    const newPin = await loginController(ctx(null), { email: user.email, pin: '705213' });
    expect(newPin.session?.token).toBeTruthy();

    const reuse = await apiError(() =>
      resetPinController(ctx(null), { token: link!.token, pin: '705214' }),
    );
    expect(reuse.code).toBe('BAD_REQUEST');
  });

  it('não revela se o e-mail existe', async () => {
    const result = ok(
      await requestPinResetController(ctx(null), { email: uniqueEmail() }),
    );
    expect(result.sent).toBe(true);
  });
});

describe('integração: varredura de vazamento', () => {
  it('nenhuma resposta de API contém dado individual do par', async () => {
    const { a, b } = await matchedCouple('ac-01');

    // A marcou Quero em ex-02; o par marcou Passo. Exibicionismo não foi liberado.
    ok(await answer(a.token, 'ex-02', { decision: 'WANT', role: 'A', reality: 'FANTASY' }));
    ok(await answer(b.token, 'ex-02', { decision: 'PASS', reality: 'FANTASY' }));

    const payloads = {
      me: ok(await meController(ctx(a.token))),
      cards: ok(await listCardsController(ctx(a.token))),
      matches: ok(await listMatchesController(ctx(a.token))),
      matchDetail: ok(await getMatchController(ctx(a.token), 'ac-01')),
      agreement: ok(await getAgreementController(ctx(a.token), null)),
      progress: ok(await progressController(ctx(a.token))),
      push: ok(await pushKeyController(ctx(a.token))),
    };

    const serialized = JSON.stringify(payloads);

    expect(serialized).not.toContain(b.email);
    expect(serialized).not.toContain('payloadEnc');
    expect(serialized).not.toContain('pinHash');
    expect(serialized).not.toContain('tokenHash');
    expect(serialized).not.toContain('codeHash');
    expect(serialized).not.toContain('failedPinAttempts');
    expect(serialized).not.toContain('"coupleId"');

    const matchKeys = collectKeys(payloads.matchDetail);
    expect(matchKeys.has('decision')).toBe(false);
    expect(matchKeys.has('userId')).toBe(false);
    expect(matchKeys.has('email')).toBe(false);

    // A vê apenas as próprias respostas; a de ex-05 nem existe para ela.
    const own = payloads.cards.items.filter((item) => item.myResponse);
    expect(own.map((item) => item.id)).toContain('ac-01');
    expect(own.map((item) => item.id)).toContain('ex-02');
    expect(own.map((item) => item.id)).not.toContain('ex-05');
    expect(payloads.cards.items.find((item) => item.id === 'ex-02')?.myResponse?.decision).toBe(
      'WANT',
    );
    expect(payloads.matches.items.map((i) => i.cardId)).not.toContain('ex-02');
  });

  it('isola casais: um casal não enxerga o outro', async () => {
    const first = await matchedCouple('ex-05');
    const second = await newCouple();

    expect(ok(await listMatchesController(ctx(second.a.token))).items).toHaveLength(0);

    const foreign = await apiError(() => getMatchController(ctx(second.a.token), 'ex-05'));
    expect(foreign.code).toBe('NOT_FOUND');

    ok(await answer(second.b.token, 'ex-01', { decision: 'WANT', role: 'B', reality: 'FANTASY' }));
    // Resposta do segundo casal em outra carta não afeta o match do primeiro.
    expect(ok(await listMatchesController(ctx(first.a.token))).items).toHaveLength(1);
  });
});

describe('integração: pausa e encerramento do espaço', () => {
  it('pausar bloqueia cartas e matches; retomar libera', async () => {
    const { a } = await newCouple();

    ok(await updateCoupleStatusController(ctx(a.token), { action: 'pause' }));
    const blocked = await apiError(() => listCardsController(ctx(a.token)));
    expect(blocked.code).toBe('COUPLE_PAUSED');

    ok(await updateCoupleStatusController(ctx(a.token), { action: 'resume' }));
    expect(ok(await listCardsController(ctx(a.token))).items).toHaveLength(60);

    ok(await updateCoupleStatusController(ctx(a.token), { action: 'end' }));
    const ended = await apiError(() => listMatchesController(ctx(a.token)));
    expect(ended.code).toBe('COUPLE_ENDED');
  });
});
