import { getDb } from './db';

export type CategoryCompletion = {
  category: string;
  total: number;
  answeredBy: Record<string, number>;
  bothCompleted: boolean;
};

/**
 * "Concluir a categoria" = ter respondido todas as cartas ativas dela.
 * Passo conta. Não depende de match, decisão ou nível de realidade.
 */
export async function computeCategoryCompletion(
  coupleId: string,
  memberIds: string[],
): Promise<CategoryCompletion[]> {
  const db = getDb();
  const ids = [...new Set(memberIds)].slice(0, 2);

  const cards = await db.card.findMany({
    where: { active: true },
    select: { id: true, category: true },
    orderBy: { order: 'asc' },
  });
  if (cards.length === 0 || ids.length === 0) {
    return [];
  }

  const cardIds = cards.map((c) => c.id);
  const responses = await db.response.findMany({
    where: { coupleId, userId: { in: ids }, cardId: { in: cardIds } },
    select: { userId: true, cardId: true },
  });

  const byCategory = new Map<string, { total: number; answered: Record<string, Set<string>> }>();
  for (const card of cards) {
    const entry = byCategory.get(card.category) ?? {
      total: 0,
      answered: Object.fromEntries(ids.map((id) => [id, new Set<string>()])),
    };
    entry.total += 1;
    byCategory.set(card.category, entry);
  }
  for (const response of responses) {
    const entry = byCategory.get(
      cards.find((c) => c.id === response.cardId)?.category ?? '',
    );
    entry?.answered[response.userId]?.add(response.cardId);
  }

  return [...byCategory.entries()].map(([category, entry]) => {
    const answeredBy = Object.fromEntries(
      ids.map((id) => [id, entry.answered[id]?.size ?? 0]),
    );
    const bothCompleted =
      ids.length === 2 &&
      ids.every((id) => (entry.answered[id]?.size ?? 0) === entry.total);
    return { category, total: entry.total, answeredBy, bothCompleted };
  });
}

async function persistReveals(
  coupleId: string,
  categories: string[],
): Promise<number> {
  if (categories.length === 0) return 0;
  const db = getDb();
  const result = await db.categoryReveal.createMany({
    data: [...new Set(categories)].map((category) => ({ coupleId, category })),
    skipDuplicates: true,
  });
  return result.count;
}

/**
 * Materializa revelações de categorias já completas em dados antigos.
 * Silencioso: nunca dispara push. Retorna o conjunto de categorias reveladas.
 */
export async function revealedCategories(
  coupleId: string,
  memberIds: string[],
): Promise<Set<string>> {
  const db = getDb();
  const [existing, completion] = await Promise.all([
    db.categoryReveal.findMany({ where: { coupleId }, select: { category: true } }),
    computeCategoryCompletion(coupleId, memberIds),
  ]);

  const newlyCompleted = completion.filter((c) => c.bothCompleted).map((c) => c.category);
  await persistReveals(coupleId, newlyCompleted);

  return new Set([...existing.map((r) => r.category), ...newlyCompleted]);
}

/** Checagem pontual, com materialização silenciosa se os dois já concluíram. */
export async function isCategoryRevealed(
  coupleId: string,
  category: string,
  memberIds: string[],
): Promise<boolean> {
  const db = getDb();
  const existing = await db.categoryReveal.findUnique({
    where: { coupleId_category: { coupleId, category } },
    select: { id: true },
  });
  if (existing) return true;

  const completion = await computeCategoryCompletion(coupleId, memberIds);
  const entry = completion.find((c) => c.category === category);
  if (!entry?.bothCompleted) return false;

  await persistReveals(coupleId, [category]);
  return true;
}

/**
 * Chamado depois de uma resposta. Retorna true apenas na primeira vez em que
 * a categoria fica completa (para o push sair uma única vez).
 */
export async function revealCategoryIfComplete(
  coupleId: string,
  category: string,
  memberIds: string[],
): Promise<boolean> {
  const completion = await computeCategoryCompletion(coupleId, memberIds);
  const entry = completion.find((c) => c.category === category);
  if (!entry?.bothCompleted) return false;

  const created = await persistReveals(coupleId, [category]);
  return created === 1;
}
