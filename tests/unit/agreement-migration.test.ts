import { describe, expect, it } from 'vitest';
import { planLegacyAgreement } from '../../scripts/migrate-agreements';

const baseRow = {
  limits: 'sem fotos',
  rules: 'avisar antes',
  safeword: 'girassol',
  safewordGesture: 'mão aberta',
  aftercare: 'banho junto',
  status: 'DRAFT' as const,
  level: 1,
};

describe('migração de acordo legado', () => {
  it('marca CONFIRMED quando os dois aprovaram o próximo nível', () => {
    const plan = planLegacyAgreement(
      baseRow,
      [
        { agreementId: 'a1', userId: 'u2', level: 2 },
        { agreementId: 'a1', userId: 'u1', level: 2 },
      ],
      ['u2', 'u1'],
    );

    expect(plan.status).toBe('CONFIRMED');
    expect(plan.confirmedByAUserId).toBe('u1');
    expect(plan.confirmedByBUserId).toBe('u2');
    expect(plan.content).toEqual({
      limits: 'sem fotos',
      rules: 'avisar antes',
      protectionHealth: '',
      safeword: 'girassol',
      safewordGesture: 'mão aberta',
      aftercare: 'banho junto',
    });
  });

  it('marca DRAFT quando só uma pessoa aprovou', () => {
    const plan = planLegacyAgreement(
      baseRow,
      [{ agreementId: 'a1', userId: 'u1', level: 2 }],
      ['u1', 'u2'],
    );
    expect(plan.status).toBe('DRAFT');
    expect(plan.confirmedByAUserId).toBeNull();
    expect(plan.confirmedByBUserId).toBeNull();
  });

  it('não considera aprovação de nível diferente', () => {
    const plan = planLegacyAgreement(
      baseRow,
      [
        { agreementId: 'a1', userId: 'u1', level: 3 },
        { agreementId: 'a1', userId: 'u2', level: 3 },
      ],
      ['u1', 'u2'],
    );
    expect(plan.status).toBe('DRAFT');
  });

  it('preserva PAUSED e ENDED', () => {
    expect(
      planLegacyAgreement({ ...baseRow, status: 'PAUSED' }, [], ['u1', 'u2']).status,
    ).toBe('PAUSED');
    expect(
      planLegacyAgreement({ ...baseRow, status: 'ENDED' }, [], ['u1', 'u2']).status,
    ).toBe('ENDED');
  });
});
