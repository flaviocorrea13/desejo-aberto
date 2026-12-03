import { z } from 'zod';

/**
 * Conteúdo do acordo, cifrado inteiro em Agreement.contentEnc.
 * Não existe coluna em claro para limites, regras, saúde ou palavra de parada.
 */
export const AgreementContentSchema = z.object({
  limits: z.string().max(4000).default(''),
  rules: z.string().max(4000).default(''),
  protectionHealth: z.string().max(4000).default(''),
  safeword: z.string().max(120).default(''),
  safewordGesture: z.string().max(120).default(''),
  aftercare: z.string().max(4000).default(''),
});

export type AgreementContent = z.infer<typeof AgreementContentSchema>;

export const AGREEMENT_STATUSES = ['DRAFT', 'CONFIRMED', 'PAUSED', 'ENDED'] as const;
export type AgreementStatusValue = (typeof AGREEMENT_STATUSES)[number];

/** A/B determinísticos: o menor id é A; o outro é B. */
export function agreementSlots(memberIds: string[]): { aId: string | null; bId: string | null } {
  const sorted = [...memberIds].sort();
  return { aId: sorted[0] ?? null, bId: sorted[1] ?? null };
}
