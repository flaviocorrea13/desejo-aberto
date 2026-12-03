import type { MatchSummary } from '@/lib/api-types';
import { evaluateMatch } from '@/lib/match-rules';
import { requireActiveCouple, requireAuth } from '../auth';
import { getDb } from '../db';
import { notFound } from '../errors';
import { revealedCategories } from '../reveal';
import { decryptAnswer, toMatchDetail, toMatchSummary } from '../serializers';
import { okResult, type ControllerResult, type RequestContext } from './types';

export async function listMatchesController(
  ctx: RequestContext,
): Promise<ControllerResult<{ items: MatchSummary[] }>> {
  const auth = await requireAuth(ctx.token);
  const couple = await requireActiveCouple(auth.user.id);
  const db = getDb();

  const matches = await db.match.findMany({
    where: { coupleId: couple.id },
    include: { card: true },
    orderBy: { createdAt: 'desc' },
  });

  const revealed = await revealedCategories(
    couple.id,
    couple.members.map((m) => m.id),
  );
  const visible = matches.filter((m) => m.card.active && revealed.has(m.card.category));

  return okResult({ items: visible.map((m) => toMatchSummary(m, m.card)) });
}

export async function getMatchController(
  ctx: RequestContext,
  cardId: string,
): Promise<ControllerResult<ReturnType<typeof toMatchDetail>>> {
  const auth = await requireAuth(ctx.token);
  const couple = await requireActiveCouple(auth.user.id);
  const db = getDb();

  const match = await db.match.findUnique({
    where: { coupleId_cardId: { coupleId: couple.id, cardId } },
    include: { card: true },
  });
  if (!match) throw notFound('Match não encontrado.');
  if (!match.card.active) throw notFound('Match não encontrado.');

  const revealed = await revealedCategories(
    couple.id,
    couple.members.map((m) => m.id),
  );
  if (!revealed.has(match.card.category)) {
    throw notFound('Match não encontrado.');
  }

  const partner = couple.members.find((m) => m.id !== auth.user.id);
  if (!partner) throw notFound('Match não encontrado.');

  const responses = await db.response.findMany({
    where: { coupleId: couple.id, cardId },
    select: { userId: true, payloadEnc: true, updatedAt: true, id: true },
  });

  const mineRow = responses.find((r) => r.userId === auth.user.id);
  const partnerRow = responses.find((r) => r.userId === partner.id);
  if (!mineRow || !partnerRow) throw notFound('Match não encontrado.');

  const mine = decryptAnswer(mineRow);
  const theirs = decryptAnswer(partnerRow);

  // Defesa em profundidade: nunca exibe detalhe se o match não vale mais,
  // mesmo que uma linha órfã exista por algum motivo.
  if (!evaluateMatch(match.card.roles, mine, theirs).matched) {
    throw notFound('Match não encontrado.');
  }

  const agreement = await db.agreement.findFirst({
    where: { coupleId: couple.id, cardId },
  });

  return okResult(
    toMatchDetail({
      match,
      card: match.card,
      mine,
      partner: theirs,
      agreement,
      viewerId: auth.user.id,
      memberIds: couple.members.map((m) => m.id),
    }),
  );
}
