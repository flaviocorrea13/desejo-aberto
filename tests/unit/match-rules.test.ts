import { describe, expect, it } from 'vitest';
import type { AnswerPayload, Reality, RoleChoice } from '@/lib/cards';
import {
  evaluateMatch,
  normalizedRoles,
  realitiesCompatible,
  roleLabelFor,
  rolesCompatible,
} from '@/lib/match-rules';

const ROLES = ['Usa', 'Descobre'] as const;

function answer(partial: {
  decision?: AnswerPayload['decision'];
  role?: RoleChoice | null;
  reality?: Reality;
  intensity?: AnswerPayload['intensity'];
}): AnswerPayload {
  return {
    decision: partial.decision ?? 'WANT',
    intensity: partial.intensity ?? null,
    role: partial.role ?? null,
    reality: partial.reality ?? 'FANTASY',
  };
}

describe('papéis', () => {
  it('carta simétrica aceita qualquer combinação', () => {
    expect(rolesCompatible([], 'A', 'A')).toBe(true);
    expect(rolesCompatible(null, null, 'B')).toBe(true);
    expect(rolesCompatible([], null, null)).toBe(true);
  });

  it('papéis diferentes completam', () => {
    expect(rolesCompatible(ROLES, 'A', 'B')).toBe(true);
    expect(rolesCompatible(ROLES, 'B', 'A')).toBe(true);
  });

  it('mesmo papel específico não completa', () => {
    expect(rolesCompatible(ROLES, 'A', 'A')).toBe(false);
    expect(rolesCompatible(ROLES, 'B', 'B')).toBe(false);
  });

  it('"tanto faz" completa com qualquer escolha', () => {
    expect(rolesCompatible(ROLES, 'EITHER', 'A')).toBe(true);
    expect(rolesCompatible(ROLES, 'B', 'EITHER')).toBe(true);
    expect(rolesCompatible(ROLES, 'EITHER', 'EITHER')).toBe(true);
  });

  it('carta com papéis exige escolha dos dois lados', () => {
    expect(rolesCompatible(ROLES, null, 'B')).toBe(false);
    expect(rolesCompatible(ROLES, 'A', null)).toBe(false);
  });

  it('normaliza papéis inválidos', () => {
    expect(normalizedRoles([])).toBeNull();
    expect(normalizedRoles(['x'])).toBeNull();
    expect(normalizedRoles(['A', 'B'])).toEqual(['A', 'B']);
  });
});

describe('realidade', () => {
  const cases: Array<[Reality, Reality, boolean]> = [
    ['FANTASY', 'FANTASY', true],
    ['FANTASY', 'MAYBE_FUTURE', true],
    ['FANTASY', 'REAL', false],
    ['MAYBE_FUTURE', 'FANTASY', true],
    ['MAYBE_FUTURE', 'MAYBE_FUTURE', true],
    ['MAYBE_FUTURE', 'REAL', true],
    ['REAL', 'FANTASY', false],
    ['REAL', 'MAYBE_FUTURE', true],
    ['REAL', 'REAL', true],
  ];

  it.each(cases)('%s + %s => %s', (mine, theirs, expected) => {
    expect(realitiesCompatible(mine, theirs)).toBe(expected);
  });
});

describe('decisão', () => {
  it('Quero + Quero combina', () => {
    expect(evaluateMatch(ROLES, answer({ decision: 'WANT', role: 'A' }), answer({ decision: 'WANT', role: 'B' }))).toEqual({
      matched: true,
      reason: 'OK',
    });
  });

  it('Quero + Talvez combina', () => {
    expect(
      evaluateMatch(ROLES, answer({ decision: 'WANT', role: 'A' }), answer({ decision: 'MAYBE', role: 'B' })).matched,
    ).toBe(true);
  });

  it('Talvez + Talvez combina (decisão do produto)', () => {
    expect(
      evaluateMatch(ROLES, answer({ decision: 'MAYBE', role: 'A' }), answer({ decision: 'MAYBE', role: 'B' })).matched,
    ).toBe(true);
  });

  it('Passo de qualquer lado derruba o match', () => {
    expect(
      evaluateMatch(ROLES, answer({ decision: 'PASS', role: 'A' }), answer({ role: 'B' })),
    ).toEqual({ matched: false, reason: 'PASS' });
    expect(
      evaluateMatch(ROLES, answer({ role: 'A' }), answer({ decision: 'PASS', role: 'B' })),
    ).toEqual({ matched: false, reason: 'PASS' });
  });

  it('resposta faltando não gera match', () => {
    expect(evaluateMatch(ROLES, answer({ role: 'A' }), null)).toEqual({
      matched: false,
      reason: 'MISSING',
    });
  });

  it('papel conflitante derruba o match', () => {
    expect(
      evaluateMatch(ROLES, answer({ role: 'A' }), answer({ role: 'A' })),
    ).toEqual({ matched: false, reason: 'ROLE' });
  });

  it('realidade incompatível derruba o match', () => {
    expect(
      evaluateMatch(
        ROLES,
        answer({ role: 'A', reality: 'FANTASY' }),
        answer({ role: 'B', reality: 'REAL' }),
      ),
    ).toEqual({ matched: false, reason: 'REALITY' });
  });

  it('carta simétrica ignora papel', () => {
    expect(
      evaluateMatch([], answer({ role: null, reality: 'REAL' }), answer({ role: null, reality: 'REAL' })),
    ).toEqual({ matched: true, reason: 'OK' });
  });
});

describe('rótulo de papel no match', () => {
  it('mapeia A/B para o texto da carta', () => {
    expect(roleLabelFor(ROLES, 'A')).toBe('Usa');
    expect(roleLabelFor(ROLES, 'B')).toBe('Descobre');
  });

  it('"tanto faz" e carta simétrica não exibem papel', () => {
    expect(roleLabelFor(ROLES, 'EITHER')).toBeNull();
    expect(roleLabelFor([], 'A')).toBeNull();
  });
});
