import { z } from 'zod';
import type { CoupleSummary } from '@/lib/api-types';
import { generateInviteCode, normalizeInviteCode, sha256 } from '../crypto';
import { getDb } from '../db';
import { badRequest, conflict, tooManyRequests } from '../errors';
import { loadCoupleForUser, requireActiveCouple, requireAuth } from '../auth';
import { recordAudit } from '../audit';
import { consumeRateLimit } from '../rate-limit';
import { toCoupleSummary } from '../serializers';
import {
  createdResult,
  okResult,
  parseBody,
  type ControllerResult,
  type RequestContext,
} from './types';

const JoinSchema = z.object({
  code: z.string().min(4).max(32),
  ageConfirmed: z.literal(true, {
    message: 'É necessário confirmar que você tem 18 anos ou mais ao entrar no espaço.',
  }),
});

const StatusSchema = z.object({ action: z.enum(['pause', 'resume', 'end']) });

export async function createCoupleController(
  ctx: RequestContext,
): Promise<ControllerResult<{ couple: CoupleSummary }>> {
  const auth = await requireAuth(ctx.token);
  const db = getDb();

  const couple = await db.$transaction(async (tx) => {
    const fresh = await tx.user.findUnique({
      where: { id: auth.user.id },
      select: { coupleId: true },
    });
    if (fresh?.coupleId) {
      throw conflict('Você já está em um espaço de casal.', 'ALREADY_IN_COUPLE');
    }
    const created = await tx.couple.create({ data: { status: 'PENDING' } });
    await tx.user.update({ where: { id: auth.user.id }, data: { coupleId: created.id } });
    return created;
  });

  return createdResult({
    couple: toCoupleSummary({
      id: couple.id,
      status: couple.status,
      members: [{ id: auth.user.id }],
      invites: [],
    }),
  });
}

export async function createInviteController(
  ctx: RequestContext,
): Promise<ControllerResult<{ code: string; expiresAt: string; note: string }>> {
  const auth = await requireAuth(ctx.token);
  const couple = await requireActiveCouple(auth.user.id);

  const limit = await consumeRateLimit(`invite:${auth.user.id}`, 10, 3600);
  if (!limit.allowed) throw tooManyRequests(limit.retryAfterSeconds);

  if (couple.members.length >= 2) {
    throw conflict('O espaço já tem duas pessoas.', 'COUPLE_FULL');
  }

  const db = getDb();
  const code = generateInviteCode();
  const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);

  await db.$transaction([
    db.invite.updateMany({
      where: { coupleId: couple.id, usedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
    db.invite.create({
      data: {
        coupleId: couple.id,
        codeHash: sha256(code),
        codeLast4: code.slice(-4),
        createdByUserId: auth.user.id,
        expiresAt,
      },
    }),
  ]);

  await recordAudit(auth.user.id, 'INVITE_CREATED');

  return createdResult({
    code: code.match(/.{1,4}/g)?.join(' ') ?? code,
    expiresAt: expiresAt.toISOString(),
    note: 'Mostre este código apenas para a pessoa com quem você quer dividir o espaço. Ele vale por 48h e só pode ser usado uma vez.',
  });
}

export async function joinCoupleController(
  ctx: RequestContext,
  input: unknown,
): Promise<ControllerResult<{ couple: CoupleSummary }>> {
  const auth = await requireAuth(ctx.token);
  const data = parseBody(JoinSchema, input);
  const code = normalizeInviteCode(data.code);
  if (code.length !== 16) throw badRequest('Código de convite inválido.');

  const db = getDb();
  const coupleId = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${auth.user.id} FOR UPDATE`;

    const fresh = await tx.user.findUnique({
      where: { id: auth.user.id },
      select: { coupleId: true },
    });
    if (fresh?.coupleId) {
      throw conflict('Você já está em um espaço de casal.', 'ALREADY_IN_COUPLE');
    }

    const invite = await tx.invite.findUnique({
      where: { codeHash: sha256(code) },
      include: { couple: { include: { members: { select: { id: true } } } } },
    });

    if (
      !invite ||
      invite.usedAt ||
      invite.revokedAt ||
      invite.expiresAt.getTime() <= Date.now()
    ) {
      throw badRequest('Convite inválido ou expirado. Peça um novo código.');
    }
    if (invite.couple.status !== 'ACTIVE' && invite.couple.status !== 'PENDING') {
      throw conflict('Este espaço de casal não está ativo.', 'COUPLE_NOT_ACTIVE');
    }
    if (invite.couple.members.length !== 1) {
      throw conflict('Este convite já foi usado.', 'INVITE_USED');
    }

    const consumed = await tx.invite.updateMany({
      where: { id: invite.id, usedAt: null, revokedAt: null },
      data: { usedAt: new Date(), usedByUserId: auth.user.id },
    });
    if (consumed.count !== 1) {
      throw conflict('Este convite já foi usado.', 'INVITE_USED');
    }

    await tx.user.update({
      where: { id: auth.user.id },
      data: { coupleId: invite.coupleId, ageConfirmedAt: new Date() },
    });

    await tx.couple.update({
      where: { id: invite.coupleId },
      data: { status: 'ACTIVE' },
    });

    return invite.coupleId;
  });

  await recordAudit(auth.user.id, 'PARTNER_JOINED');

  const couple = await loadCoupleForUser(auth.user.id);
  return okResult({
    couple: toCoupleSummary(
      couple ?? {
        id: coupleId,
        status: 'ACTIVE' as const,
        members: [{ id: auth.user.id }],
        invites: [],
      },
    ),
  });
}

export async function updateCoupleStatusController(
  ctx: RequestContext,
  input: unknown,
): Promise<ControllerResult<{ couple: CoupleSummary | null }>> {
  const auth = await requireAuth(ctx.token);
  const data = parseBody(StatusSchema, input);
  const couple = await loadCoupleForUser(auth.user.id);
  if (!couple) throw conflict('Você ainda não tem um espaço de casal.', 'NO_COUPLE');

  const db = getDb();
  const now = new Date();

  if (data.action === 'pause') {
    if (couple.status !== 'ACTIVE') throw conflict('Este espaço não está ativo.', 'NOT_ACTIVE');
    await db.couple.update({
      where: { id: couple.id },
      data: { status: 'PAUSED', pausedAt: now, pausedByUserId: auth.user.id },
    });
  } else if (data.action === 'resume') {
    if (couple.status !== 'PAUSED') throw conflict('Este espaço não está pausado.', 'NOT_PAUSED');
    await db.couple.update({
      where: { id: couple.id },
      data: { status: 'ACTIVE', pausedAt: null, pausedByUserId: null },
    });
  } else {
    if (couple.status === 'ENDED') {
      throw conflict('Este espaço já foi encerrado.', 'ALREADY_ENDED');
    }
    await db.couple.update({
      where: { id: couple.id },
      data: { status: 'ENDED', endedAt: now, endedByUserId: auth.user.id },
    });
  }

  const updated = await loadCoupleForUser(auth.user.id);
  return okResult({ couple: updated ? toCoupleSummary(updated) : null });
}
