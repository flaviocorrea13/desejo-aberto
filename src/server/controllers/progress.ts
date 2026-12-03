import type { CategoryProgress, ProgressView } from '@/lib/api-types';
import { requireActiveCouple, requireAuth } from '../auth';
import {
  computeCategoryCompletion,
  revealedCategories,
} from '../reveal';
import { okResult, type ControllerResult, type RequestContext } from './types';

/**
 * Progresso apenas do usuário logado.
 * O status do par é um booleano por categoria e só é revelado depois que EU
 * concluí a categoria ("aguardando seu par" / "liberada"). Nunca expõe
 * contagem, resposta ou decisão do par.
 */
export async function progressController(
  ctx: RequestContext,
): Promise<ControllerResult<ProgressView>> {
  const auth = await requireAuth(ctx.token);
  const couple = await requireActiveCouple(auth.user.id);
  const memberIds = couple.members.map((m) => m.id);

  const [completion, revealed] = await Promise.all([
    computeCategoryCompletion(couple.id, memberIds),
    revealedCategories(couple.id, memberIds),
  ]);

  const categories: CategoryProgress[] = completion.map((entry) => {
    const answered = entry.answeredBy[auth.user.id] ?? 0;
    const myCompleted = entry.total > 0 && answered === entry.total;
    const isRevealed = revealed.has(entry.category);
    const hasPartner = memberIds.length >= 2;

    return {
      category: entry.category,
      total: entry.total,
      answered,
      myCompleted,
      revealed: isRevealed,
      peerStatus:
        !myCompleted || !hasPartner ? 'unknown' : isRevealed ? 'complete' : 'waiting',
    };
  });

  const totalAnswered = categories.reduce((sum, c) => sum + c.answered, 0);
  const totalCards = categories.reduce((sum, c) => sum + c.total, 0);

  return okResult({
    total: { answered: totalAnswered, total: totalCards },
    categories,
  });
}
