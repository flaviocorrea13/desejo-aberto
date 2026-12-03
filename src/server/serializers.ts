import type { Agreement, Card, Invite, Match, User } from '@prisma/client';
import type {
  AgreementView,
  CardView,
  CoupleSummary,
  MatchDetailView,
  MatchSummary,
  Me,
  MyResponse,
} from '@/lib/api-types';
import { AgreementContentSchema, agreementSlots } from '@/lib/agreement';
import { AnswerPayloadSchema, type AnswerPayload } from '@/lib/cards';
import { roleLabelFor } from '@/lib/match-rules';
import { decryptJson } from './crypto';

export const THIRD_PARTY_WARNING =
  'Match mostra desejo em comum. Terceiros não estão no app, e o consentimento deles é combinado fora dele.';

export function cardRolesTuple(roles: string[]): [string, string] | null {
  if (roles.length !== 2) return null;
  return [roles[0]!, roles[1]!];
}

/** Decifra e valida o formato. Lança se o payload estiver corrompido. */
export function decryptAnswer(row: { payloadEnc: string }): AnswerPayload {
  return AnswerPayloadSchema.parse(decryptJson<unknown>(row.payloadEnc));
}

export function toMyResponse(
  row: { payloadEnc: string; updatedAt: Date } | null | undefined,
): MyResponse | null {
  if (!row) return null;
  const answer = decryptAnswer(row);
  return {
    decision: answer.decision,
    intensity: answer.intensity,
    role: answer.role,
    reality: answer.reality,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toCardView(
  card: Card,
  myResponse: { payloadEnc: string; updatedAt: Date } | null,
): CardView {
  return {
    id: card.id,
    category: card.category,
    title: card.title,
    text: card.text,
    roles: cardRolesTuple(card.roles),
    myResponse: toMyResponse(myResponse),
    // Nunca inclui resposta do par, contagem do par ou qualquer derivado dela.
  };
}

export function toMe(user: User, couple: CoupleSummary | null): Me {
  return {
    id: user.id,
    email: user.email,
    ageConfirmedAt: user.ageConfirmedAt.toISOString(),
    couple,
  };
}

export function toCoupleSummary(
  couple: {
    id: string;
    status: 'PENDING' | 'ACTIVE' | 'PAUSED' | 'ENDED';
    members: Array<{ id: string }>;
    invites: Invite[];
  },
  now = new Date(),
): CoupleSummary {
  const activeInvite = couple.invites.find(
    (i) => !i.usedAt && !i.revokedAt && i.expiresAt.getTime() > now.getTime(),
  );
  return {
    id: couple.id,
    status: couple.status,
    memberCount: couple.members.length,
    isComplete: couple.members.length >= 2,
    invite: activeInvite
      ? { last4: activeInvite.codeLast4, expiresAt: activeInvite.expiresAt.toISOString() }
      : null,
  };
}

export function toMatchSummary(match: Match, card: Card): MatchSummary {
  return {
    cardId: card.id,
    category: card.category,
    title: card.title,
    matchedAt: match.createdAt.toISOString(),
  };
}

export function toAgreementView(
  agreement: Agreement,
  viewerId: string,
  memberIds: string[],
): AgreementView {
  const content = AgreementContentSchema.parse(decryptJson<unknown>(agreement.contentEnc));
  const { aId, bId } = agreementSlots(memberIds);
  const viewerIsA = aId === viewerId;
  const myConfirmed = viewerIsA
    ? agreement.confirmedByAUserId === viewerId
    : agreement.confirmedByBUserId === viewerId;
  const partnerConfirmed = viewerIsA
    ? Boolean(bId && agreement.confirmedByBUserId === bId)
    : Boolean(aId && agreement.confirmedByAUserId === aId);

  return {
    id: agreement.id,
    cardId: agreement.cardId,
    scope: agreement.cardId ? 'card' : 'general',
    ...content,
    status: agreement.status,
    myConfirmed,
    partnerConfirmed,
    updatedAt: agreement.updatedAt.toISOString(),
  };
}

export function toMatchDetail(input: {
  match: Match;
  card: Card;
  mine: AnswerPayload;
  partner: AnswerPayload;
  agreement: Agreement | null;
  viewerId: string;
  memberIds: string[];
}): MatchDetailView {
  const { card, mine, partner } = input;
  const roles = cardRolesTuple(card.roles);
  return {
    card: {
      id: card.id,
      category: card.category,
      title: card.title,
      text: card.text,
      roles,
    },
    matchedAt: input.match.createdAt.toISOString(),
    mine: {
      role: roleLabelFor(card.roles, mine.role),
      reality: mine.reality,
      intensity: mine.intensity,
    },
    partner: {
      role: roleLabelFor(card.roles, partner.role),
      reality: partner.reality,
      intensity: partner.intensity,
    },
    agreement: input.agreement
      ? toAgreementView(input.agreement, input.viewerId, input.memberIds)
      : null,
    warning: THIRD_PARTY_WARNING,
  };
}
