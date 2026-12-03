import type { Agreement, Card, Match, User } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import type { AnswerPayload } from '@/lib/cards';
import { encryptJson } from '@/server/crypto';
import {
  THIRD_PARTY_WARNING,
  toAgreementView,
  toCardView,
  toCoupleSummary,
  toMatchDetail,
  toMe,
} from '@/server/serializers';

const card: Card = {
  id: 'ex-01',
  category: 'Exibicionismo',
  title: 'Peça-segredo',
  text: 'Texto de teste com tamanho suficiente para a carta.',
  roles: ['Usa', 'Descobre'],
  order: 0,
  active: true,
};

const answer: AnswerPayload = {
  decision: 'WANT',
  intensity: 'VERY',
  role: 'A',
  reality: 'MAYBE_FUTURE',
};

function encryptedRow(payload: AnswerPayload) {
  const { payloadEnc } = encryptJson(payload);
  return { payloadEnc, updatedAt: new Date('2026-01-01T00:00:00.000Z') };
}

function collectKeys(value: unknown, acc = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, acc);
    return acc;
  }
  if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      acc.add(key);
      collectKeys(item, acc);
    }
  }
  return acc;
}

describe('DTO de carta', () => {
  it('expõe apenas a MINHA resposta com campos fechados', () => {
    const view = toCardView(card, encryptedRow(answer));
    expect(Object.keys(view).sort()).toEqual(
      ['category', 'id', 'myResponse', 'roles', 'text', 'title'].sort(),
    );
    expect(Object.keys(view.myResponse!).sort()).toEqual(
      ['decision', 'intensity', 'reality', 'role', 'updatedAt'].sort(),
    );
  });

  it('não inclui nada quando não há resposta minha', () => {
    const view = toCardView(card, null);
    expect(view.myResponse).toBeNull();
  });
});

describe('DTO de casal', () => {
  it('não expõe e-mails dos membros, só contagem', () => {
    const summary = toCoupleSummary({
      id: 'couple-1',
      status: 'ACTIVE',
      members: [{ id: 'u1' }, { id: 'u2' }],
      invites: [],
    });
    expect(Object.keys(summary).sort()).toEqual(
      ['id', 'invite', 'isComplete', 'memberCount', 'status'].sort(),
    );
    expect(JSON.stringify(summary)).not.toContain('@');
  });

  it('mostra do convite apenas os 4 últimos dígitos e a validade', () => {
    const summary = toCoupleSummary({
      id: 'couple-1',
      status: 'ACTIVE',
      members: [{ id: 'u1' }],
      invites: [
        {
          id: 'i1',
          coupleId: 'couple-1',
          codeHash: 'hash-secreto',
          codeLast4: 'NPQR',
          createdByUserId: 'u1',
          expiresAt: new Date(Date.now() + 60_000),
          usedAt: null,
          usedByUserId: null,
          revokedAt: null,
          createdAt: new Date(),
        },
      ],
    });
    expect(summary.invite).toEqual({
      last4: 'NPQR',
      expiresAt: expect.any(String),
    });
    expect(JSON.stringify(summary)).not.toContain('hash-secreto');
  });
});

describe('DTO de match', () => {
  const match: Match = {
    id: 'm1',
    coupleId: 'couple-1',
    cardId: card.id,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  it('não tem decisão, e-mail, ids internos nem payload cifrado', () => {
    const detail = toMatchDetail({
      match,
      card,
      mine: answer,
      partner: { ...answer, role: 'B', reality: 'REAL' },
      agreement: null,
      viewerId: 'u1',
      memberIds: ['u1', 'u2'],
    });

    const keys = collectKeys(detail);
    for (const forbidden of [
      'decision',
      'email',
      'userId',
      'payloadEnc',
      'pinHash',
      'tokenHash',
      'codeHash',
      'coupleId',
    ]) {
      expect(keys.has(forbidden), forbidden).toBe(false);
    }
    expect(JSON.stringify(detail)).not.toContain('u2');
    expect(detail.warning).toBe(THIRD_PARTY_WARNING);
  });

  it('mostra papéis, realidade e intensidade dos dois', () => {
    const detail = toMatchDetail({
      match,
      card,
      mine: { ...answer, role: 'A', reality: 'FANTASY' },
      partner: { ...answer, role: 'B', reality: 'MAYBE_FUTURE' },
      agreement: null,
      viewerId: 'u1',
      memberIds: ['u1', 'u2'],
    });

    expect(detail.mine).toEqual({ role: 'Usa', reality: 'FANTASY', intensity: 'VERY' });
    expect(detail.partner).toEqual({
      role: 'Descobre',
      reality: 'MAYBE_FUTURE',
      intensity: 'VERY',
    });
  });

  it('não mostra papel fixo quando a escolha é "tanto faz"', () => {
    const detail = toMatchDetail({
      match,
      card,
      mine: { ...answer, role: 'EITHER' },
      partner: { ...answer, role: 'B' },
      agreement: null,
      viewerId: 'u1',
      memberIds: ['u1', 'u2'],
    });
    expect(detail.mine.role).toBeNull();
    expect(detail.partner.role).toBe('Descobre');
  });
});

describe('DTO de usuário', () => {
  it('mostra só o meu e-mail e o resumo do casal', () => {
    const user = {
      id: 'u1',
      email: 'eu@exemplo.com',
      pinHash: 'hash',
      pinUpdatedAt: new Date(),
      ageConfirmedAt: new Date('2026-01-01T00:00:00.000Z'),
      termsAcceptedAt: new Date('2026-01-01T00:00:00.000Z'),
      coupleId: 'couple-1',
      failedPinAttempts: 0,
      lockedUntil: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    } satisfies User;

    const me = toMe(user, {
      id: 'couple-1',
      status: 'ACTIVE',
      memberCount: 2,
      isComplete: true,
      invite: null,
    });

    expect(Object.keys(me).sort()).toEqual(
      ['ageConfirmedAt', 'couple', 'email', 'id'].sort(),
    );
    const keys = collectKeys(me);
    expect(keys.has('pinHash')).toBe(false);
    expect(keys.has('failedPinAttempts')).toBe(false);
  });
});

describe('DTO de acordo', () => {
  const content = {
    limits: 'sem fotos',
    rules: 'avisar antes',
    protectionHealth: 'preservativo sempre',
    safeword: 'girassol',
    safewordGesture: 'mão aberta',
    aftercare: 'banho junto',
  };

  function agreementWith(overrides: Partial<Agreement> = {}): Agreement {
    const encrypted = encryptJson(content);
    return {
      id: 'a1',
      coupleId: 'couple-1',
      cardId: 'ex-01',
      scopeKey: 'ex-01',
      contentEnc: encrypted.payloadEnc,
      keyVersion: encrypted.keyVersion,
      status: 'CONFIRMED',
      confirmedByAUserId: 'u1',
      confirmedByBUserId: 'u2',
      confirmedAAt: new Date(),
      confirmedBAt: new Date(),
      pausedAt: null,
      pausedByUserId: null,
      endedAt: null,
      endedByUserId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides,
    };
  }

  it('decifra o conteúdo e expõe as confirmações, sem ids de terceiros', () => {
    const agreement = agreementWith();
    const view = toAgreementView(agreement, 'u1', ['u2', 'u1']);

    expect(view).toMatchObject(content);
    expect(view.myConfirmed).toBe(true);
    expect(view.partnerConfirmed).toBe(true);
    expect(view.status).toBe('CONFIRMED');
    expect(Object.keys(view)).not.toContain('contentEnc');
    expect(JSON.stringify(view)).not.toContain('u2');
    expect(JSON.stringify(view)).not.toContain(agreement.contentEnc);
  });

  it('mostra confirmação parcial corretamente para cada lado', () => {
    const agreement = agreementWith({ confirmedByBUserId: null, confirmedBAt: null });

    const viewA = toAgreementView(agreement, 'u1', ['u1', 'u2']);
    expect(viewA.myConfirmed).toBe(true);
    expect(viewA.partnerConfirmed).toBe(false);

    const viewB = toAgreementView(agreement, 'u2', ['u1', 'u2']);
    expect(viewB.myConfirmed).toBe(false);
    expect(viewB.partnerConfirmed).toBe(true);
  });
});
