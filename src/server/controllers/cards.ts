import { AnswerInputSchema } from '@/lib/cards';
import type { CardsView } from '@/lib/api-types';
import { requireActiveCouple, requireAuth } from '../auth';
import { encryptJson } from '../crypto';
import { getDb } from '../db';
import { ApiError, badRequest, conflict, notFound } from '../errors';
import { recomputeMatch } from '../match';
import { notifyCategoryReveal } from '../push';
import { isCategoryRevealed, revealCategoryIfComplete } from '../reveal';
import { toCardView } from '../serializers';
import {
  okResult,
  parseBody,
  type ControllerResult,
  type RequestContext,
} from './types';

export async function listCardsController(
  ctx: RequestContext,
): Promise<ControllerResult<CardsView>> {
  const auth = await requireAuth(ctx.token);
  const couple = await requireActiveCouple(auth.user.id);
  const db = getDb();

  const [cards, myResponses] = await Promise.all([
    db.card.findMany({ where: { active: true }, orderBy: { order: 'asc' } }),
    db.response.findMany({
      where: { coupleId: couple.id, userId: auth.user.id },
    }),
  ]);

  const byCard = new Map(myResponses.map((r) => [r.cardId, r]));

  return okResult({
    total: cards.length,
    answeredCount: myResponses.length,
    items: cards.map((card) => toCardView(card, byCard.get(card.id) ?? null)),
  });
}

export async function putResponseController(
  ctx: RequestContext,
  cardId: string,
  input: unknown,
): Promise<ControllerResult<{ card: ReturnType<typeof toCardView> }>> {
  const auth = await requireAuth(ctx.token);
  const couple = await requireActiveCouple(auth.user.id);
  const data = parseBody(AnswerInputSchema, input);

  const db = getDb();
  const card = await db.card.findUnique({ where: { id: cardId } });
  if (!card || !card.active) throw notFound('Carta não encontrada.');

  const hasRoles = card.roles.length === 2;
  const wantsToPlay = data.decision !== 'PASS';
  const memberIds = couple.members.map((m) => m.id);

  // Depois da revelação, a categoria é travada para promoções: apenas Passo.
  const alreadyRevealed = await isCategoryRevealed(couple.id, card.category, memberIds);
  if (alreadyRevealed && wantsToPlay) {
    throw new ApiError(
      409,
      'CATEGORY_REVEALED',
      'Esta categoria já foi liberada. Depois da revelação, só é possível marcar Passo.',
    );
  }

  if (hasRoles && wantsToPlay && !data.role) {
    throw badRequest('Escolha um dos papéis da carta (ou "Tanto faz").', { field: 'role' });
  }
  if (!hasRoles && data.role) {
    throw badRequest('Esta carta não tem papéis para escolher.', { field: 'role' });
  }

  const payload = {
    decision: data.decision,
    intensity: data.intensity ?? null,
    role: hasRoles && wantsToPlay ? (data.role ?? null) : null,
    reality: data.reality,
  };

  const encrypted = encryptJson(payload);

  const saved = await db.response.upsert({
    where: { userId_cardId: { userId: auth.user.id, cardId } },
    create: {
      coupleId: couple.id,
      userId: auth.user.id,
      cardId,
      payloadEnc: encrypted.payloadEnc,
      keyVersion: encrypted.keyVersion,
    },
    update: {
      coupleId: couple.id,
      payloadEnc: encrypted.payloadEnc,
      keyVersion: encrypted.keyVersion,
    },
  });

  await recomputeMatch(couple.id, cardId);

  const justRevealed = await revealCategoryIfComplete(couple.id, card.category, memberIds);
  if (justRevealed) {
    void notifyCategoryReveal(memberIds).catch(() => undefined);
  }

  // Resposta idêntica independentemente do estado do par: nada de "matchActive".
  return okResult({ card: toCardView(card, saved) });
}

export async function deleteResponseController(
  ctx: RequestContext,
  cardId: string,
): Promise<ControllerResult<{ removed: true }>> {
  const auth = await requireAuth(ctx.token);
  const couple = await requireActiveCouple(auth.user.id);
  const db = getDb();

  const card = await db.card.findUnique({
    where: { id: cardId },
    select: { id: true, category: true, active: true },
  });
  if (!card || !card.active) throw notFound('Carta não encontrada.');

  const memberIds = couple.members.map((m) => m.id);
  const revealed = await isCategoryRevealed(couple.id, card.category, memberIds);
  if (revealed) {
    throw conflict(
      'Esta categoria já foi liberada. Marque Passo em vez de apagar a resposta.',
      'CATEGORY_REVEALED',
    );
  }

  await db.response.deleteMany({ where: { userId: auth.user.id, cardId } });
  await recomputeMatch(couple.id, cardId);

  return okResult({ removed: true } as const);
}
