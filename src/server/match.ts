import { createHash } from 'node:crypto';
import { evaluateMatch } from '@/lib/match-rules';
import { getDb } from './db';
import { decryptAnswer } from './serializers';

function advisoryKey(coupleId: string, cardId: string): number {
  const digest = createHash('sha256').update(`${coupleId}:${cardId}`).digest();
  return digest.readInt32BE(0);
}

export type RecomputeOutcome = { matched: boolean; becameMatch: boolean };

/**
 * Recalcula o match de UMA carta para UM casal, de forma idempotente.
 *
 * - Só roda no servidor.
 * - Usa advisory lock para dois celulares respondendo ao mesmo tempo não
 *   produzirem estados divergentes.
 * - Se o match deixar de valer (Passo, papel, realidade), a linha é apagada
 *   em silêncio. Não há histórico de match: histórico seria vazamento.
 */
export async function recomputeMatch(
  coupleId: string,
  cardId: string,
): Promise<RecomputeOutcome> {
  const db = getDb();

  const outcome = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${advisoryKey(coupleId, cardId)})`;

    const couple = await tx.couple.findUnique({
      where: { id: coupleId },
      select: { status: true, members: { select: { id: true } } },
    });

    const existing = await tx.match.findUnique({
      where: { coupleId_cardId: { coupleId, cardId } },
      select: { id: true },
    });

    const removeMatch = async (): Promise<void> => {
      if (!existing) return;
      await tx.match.delete({ where: { id: existing.id } });
      // Acordo da carta deixa de existir junto com o match.
      await tx.agreement.deleteMany({ where: { coupleId, cardId } });
    };

    if (!couple || couple.status !== 'ACTIVE' || couple.members.length < 2) {
      await removeMatch();
      return { matched: false, becameMatch: false };
    }

    const [card, responses] = await Promise.all([
      tx.card.findUnique({ where: { id: cardId }, select: { roles: true } }),
      tx.response.findMany({ where: { coupleId, cardId } }),
    ]);

    if (!card) {
      await removeMatch();
      return { matched: false, becameMatch: false };
    }

    const byUser = new Map(responses.map((r) => [r.userId, r]));
    const firstId = couple.members[0]!.id;
    const secondId = couple.members[1]!.id;
    const first = byUser.get(firstId);
    const second = byUser.get(secondId);

    let matched = false;
    if (first && second) {
      matched = evaluateMatch(card.roles, decryptAnswer(first), decryptAnswer(second)).matched;
    }

    if (matched) {
      if (existing) {
        await tx.match.update({ where: { id: existing.id }, data: { updatedAt: new Date() } });
      } else {
        await tx.match.create({ data: { coupleId, cardId } });
      }
    } else if (existing) {
      await removeMatch();
    }

    return { matched, becameMatch: matched && !existing };
  });

  // Push não sai aqui: a revelação da categoria é o gatilho (ver cards.ts).
  return outcome;
}
