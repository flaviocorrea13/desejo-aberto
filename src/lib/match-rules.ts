import type { AnswerPayload } from './cards';
import type { Reality, RoleChoice } from './cards';

export type MatchReason =
  | 'OK'
  | 'MISSING'
  | 'PASS'
  | 'DECISION'
  | 'ROLE'
  | 'REALITY';

export type MatchEvaluation = {
  matched: boolean;
  reason: MatchReason;
};

/** Cartas simétricas vêm do banco como [] (sem papéis) ou como par [A, B]. */
export function normalizedRoles(roles: readonly string[] | null | undefined): [string, string] | null {
  if (!roles || roles.length !== 2) return null;
  return [roles[0]!, roles[1]!];
}

/**
 * Papéis se completam quando:
 *  - a carta é simétrica; ou
 *  - as escolhas são diferentes (um em cada papel); ou
 *  - pelo menos um marcou "Tanto faz".
 * Mesmo papel específico nos dois => sem match.
 */
export function rolesCompatible(
  roles: readonly string[] | null | undefined,
  mine: RoleChoice | null,
  theirs: RoleChoice | null,
): boolean {
  if (!normalizedRoles(roles)) return true;
  if (mine === null || theirs === null) return false;
  if (mine === 'EITHER' || theirs === 'EITHER') return true;
  return mine !== theirs;
}

/**
 * Matriz de realidade:
 *   FANTASY     + FANTASY       = sim
 *   FANTASY     + MAYBE_FUTURE  = sim
 *   MAYBE_FUTURE+ MAYBE_FUTURE  = sim  (decisão do produto)
 *   MAYBE_FUTURE+ REAL          = sim
 *   REAL        + REAL          = sim
 *   FANTASY     + REAL          = não
 */
export function realitiesCompatible(mine: Reality, theirs: Reality): boolean {
  if (mine === 'FANTASY' && theirs === 'REAL') return false;
  if (mine === 'REAL' && theirs === 'FANTASY') return false;
  return true;
}

/**
 * Função pura, o coração do produto. Recebe as duas respostas já decifradas
 * e devolve apenas "casou ou não" + motivo (o motivo nunca vai para o cliente
 * do outro lado; serve para log interno redigido e testes).
 */
export function evaluateMatch(
  roles: readonly string[] | null | undefined,
  mine: AnswerPayload | null | undefined,
  theirs: AnswerPayload | null | undefined,
): MatchEvaluation {
  if (!mine || !theirs) return { matched: false, reason: 'MISSING' };
  if (mine.decision === 'PASS' || theirs.decision === 'PASS') {
    return { matched: false, reason: 'PASS' };
  }
  if (!isOpen(mine) || !isOpen(theirs)) {
    return { matched: false, reason: 'DECISION' };
  }
  if (!rolesCompatible(roles, mine.role, theirs.role)) {
    return { matched: false, reason: 'ROLE' };
  }
  if (!realitiesCompatible(mine.reality, theirs.reality)) {
    return { matched: false, reason: 'REALITY' };
  }
  return { matched: true, reason: 'OK' };
}

function isOpen(answer: AnswerPayload): boolean {
  return answer.decision === 'WANT' || answer.decision === 'MAYBE';
}

/**
 * Papel exibido para uma pessoa no match.
 * - carta simétrica -> null
 * - "Tanto faz" -> null (não há papel fixo a exibir)
 * - A/B -> rótulo da carta
 */
export function roleLabelFor(
  roles: readonly string[] | null | undefined,
  choice: RoleChoice | null,
): string | null {
  const pair = normalizedRoles(roles);
  if (!pair || choice === null || choice === 'EITHER') return null;
  return choice === 'A' ? pair[0] : pair[1];
}
