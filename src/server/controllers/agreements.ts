import type { Agreement } from '@prisma/client';
import { z } from 'zod';
import type { AgreementView } from '@/lib/api-types';
import { AgreementContentSchema } from '@/lib/agreement';
import { requireActiveCouple, requireAuth } from '../auth';
import { encryptJson } from '../crypto';
import { getDb } from '../db';
import { badRequest, conflict, notFound } from '../errors';
import { agreementSlots } from '@/lib/agreement';
import { isCategoryRevealed } from '../reveal';
import { toAgreementView } from '../serializers';
import {
  okResult,
  parseBody,
  type ControllerResult,
  type RequestContext,
} from './types';

const StatusSchema = z.object({ action: z.enum(['pause', 'resume', 'end']) });

async function loadAgreement(agreementId: string, coupleId: string): Promise<Agreement> {
  const db = getDb();
  const agreement = await db.agreement.findFirst({
    where: { id: agreementId, coupleId },
  });
  if (!agreement) throw notFound('Acordo nÃ£o encontrado.');
  return agreement;
}

async function assertMatchRevealed(
  coupleId: string,
  cardId: string,
  memberIds: string[],
): Promise<void> {
  const db = getDb();
  const match = await db.match.findUnique({
    where: { coupleId_cardId: { coupleId, cardId } },
    select: { id: true, card: { select: { category: true } } },
  });
  if (!match) throw notFound('Match nÃ£o encontrado.');

  const revealed = await isCategoryRevealed(coupleId, match.card.category, memberIds);
  if (!revealed) throw notFound('Match ainda nÃ£o liberado.');
}

function viewFor(
  agreement: Agreement,
  viewerId: string,
  memberIds: string[],
): AgreementView {
  return toAgreementView(agreement, viewerId, memberIds);
}

export async function getAgreementController(
  ctx: RequestContext,
  cardId: string | null,
): Promise<ControllerResult<{ agreement: AgreementView | null }>> {
  const auth = await requireAuth(ctx.token);
  const couple = await requireActiveCouple(auth.user.id);
  const db = getDb();

  if (cardId) await assertMatchRevealed(couple.id, cardId, couple.members.map((m) => m.id));

  const agreement = await db.agreement.findFirst({
    where: { coupleId: couple.id, cardId },
  });

  return okResult({
    agreement: agreement
      ? viewFor(
          agreement,
          auth.user.id,
          couple.members.map((m) => m.id),
        )
      : null,
  });
}

export async function upsertAgreementController(
  ctx: RequestContext,
  cardId: string | null,
  input: unknown,
): Promise<ControllerResult<{ agreement: AgreementView }>> {
  const auth = await requireAuth(ctx.token);
  const couple = await requireActiveCouple(auth.user.id);
  const data = parseBody(AgreementContentSchema, input);
  const db = getDb();

  if (cardId) await assertMatchRevealed(couple.id, cardId, couple.members.map((m) => m.id));

  const scopeKey = cardId ?? 'general';

  const existing = await db.agreement.findUnique({
    where: { coupleId_scopeKey: { coupleId: couple.id, scopeKey } },
    select: { id: true, status: true },
  });
  if (existing?.status === 'ENDED') {
    throw conflict('Este acordo foi encerrado e nÃ£o pode ser editado.', 'AGREEMENT_ENDED');
  }

  const encrypted = encryptJson(data);
  // Editar o conteÃºdo invalida confirmaÃ§Ãµes anteriores: consentimento Ã© sobre
  // o texto atual, nÃ£o sobre uma versÃ£o antiga.
  const status = existing?.status === 'PAUSED' ? 'PAUSED' : 'DRAFT';

  const agreement = await db.agreement.upsert({
    where: { coupleId_scopeKey: { coupleId: couple.id, scopeKey } },
    create: {
      coupleId: couple.id,
      cardId,
      scopeKey,
      contentEnc: encrypted.payloadEnc,
      keyVersion: encrypted.keyVersion,
      status,
    },
    update: {
      contentEnc: encrypted.payloadEnc,
      keyVersion: encrypted.keyVersion,
      status,
      confirmedByAUserId: null,
      confirmedAAt: null,
      confirmedByBUserId: null,
      confirmedBAt: null,
    },
  });

  return okResult({
    agreement: viewFor(
      agreement,
      auth.user.id,
      couple.members.map((m) => m.id),
    ),
  });
}

export async function confirmAgreementController(
  ctx: RequestContext,
  agreementId: string,
): Promise<ControllerResult<{ agreement: AgreementView }>> {
  const auth = await requireAuth(ctx.token);
  const couple = await requireActiveCouple(auth.user.id);
  const memberIds = couple.members.map((m) => m.id);
  const { aId, bId } = agreementSlots(memberIds);
  if (!aId || !bId) {
    throw conflict('O espaÃ§o precisa de duas pessoas para confirmar um acordo.', 'COUPLE_INCOMPLETE');
  }

  const agreement = await loadAgreement(agreementId, couple.id);
  if (agreement.status === 'ENDED') {
    throw conflict('Este acordo foi encerrado.', 'AGREEMENT_ENDED');
  }
  if (agreement.status === 'PAUSED') {
    throw conflict('Retome o acordo antes de confirmar.', 'AGREEMENT_PAUSED');
  }

  const db = getDb();
  const updated = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Agreement" WHERE id = ${agreement.id} FOR UPDATE`;

    const current = await tx.agreement.findUniqueOrThrow({ where: { id: agreement.id } });
    if (current.status === 'ENDED' || current.status === 'PAUSED') {
      throw conflict('Este acordo nÃ£o estÃ¡ disponÃ­vel para confirmaÃ§Ã£o.', 'AGREEMENT_NOT_OPEN');
    }

    const confirmsA = auth.user.id === aId;
    let next = await tx.agreement.update({
      where: { id: current.id },
      data: confirmsA
        ? { confirmedByAUserId: auth.user.id, confirmedAAt: new Date() }
        : { confirmedByBUserId: auth.user.id, confirmedBAt: new Date() },
    });

    if (next.confirmedByAUserId && next.confirmedByBUserId && next.status === 'DRAFT') {
      next = await tx.agreement.update({
        where: { id: next.id },
        data: { status: 'CONFIRMED' },
      });
    }
    return next;
  });

  return okResult({ agreement: viewFor(updated, auth.user.id, memberIds) });
}

export async function updateAgreementStatusController(
  ctx: RequestContext,
  agreementId: string,
  input: unknown,
): Promise<ControllerResult<{ agreement: AgreementView }>> {
  const auth = await requireAuth(ctx.token);
  const couple = await requireActiveCouple(auth.user.id);
  const data = parseBody(StatusSchema, input);
  const db = getDb();

  const agreement = await loadAgreement(agreementId, couple.id);
  const now = new Date();

  if (data.action === 'pause') {
    if (agreement.status === 'ENDED') {
      throw conflict('Este acordo jÃ¡ foi encerrado.', 'ALREADY_ENDED');
    }
    if (agreement.status === 'PAUSED') {
      throw conflict('Este acordo jÃ¡ estÃ¡ pausado.', 'NOT_ACTIVE');
    }
    await db.agreement.update({
      where: { id: agreement.id },
      data: { status: 'PAUSED', pausedAt: now, pausedByUserId: auth.user.id },
    });
  } else if (data.action === 'resume') {
    if (agreement.status !== 'PAUSED') {
      throw conflict('Este acordo nÃ£o estÃ¡ pausado.', 'NOT_PAUSED');
    }
    const bothConfirmed = Boolean(agreement.confirmedByAUserId && agreement.confirmedByBUserId);
    await db.agreement.update({
      where: { id: agreement.id },
      data: {
        status: bothConfirmed ? 'CONFIRMED' : 'DRAFT',
        pausedAt: null,
        pausedByUserId: null,
      },
    });
  } else {
    if (agreement.status === 'ENDED') {
      throw conflict('Este acordo jÃ¡ foi encerrado.', 'ALREADY_ENDED');
    }
    await db.agreement.update({
      where: { id: agreement.id },
      data: { status: 'ENDED', endedAt: now, endedByUserId: auth.user.id },
    });
  }

  const updated = await loadAgreement(agreement.id, couple.id);
  return okResult({
    agreement: viewFor(
      updated,
      auth.user.id,
      couple.members.map((m) => m.id),
    ),
  });
}

