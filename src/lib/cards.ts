import { z } from 'zod';

/**
 * Vocabulário do domínio. Tudo que é sensível fica neste formato e é cifrado
 * antes de tocar o banco. Os rótulos em PT-BR são a única forma que chega à UI.
 */

export const CARD_CATEGORIES = [
  'Exibicionismo',
  'Voyeurismo',
  'Hotwife',
  'Cuckold',
  'Troca de lugares',
  'Roleplay',
  'Lugares',
  'Conversa e ciúme',
  'Acordos',
  'Depois e cuidado',
] as const;

export type CardCategory = (typeof CARD_CATEGORIES)[number];

export const DECISIONS = ['WANT', 'MAYBE', 'PASS'] as const;
export type Decision = (typeof DECISIONS)[number];

export const INTENSITIES = ['OPEN', 'YES', 'VERY'] as const;
export type Intensity = (typeof INTENSITIES)[number];

export const REALITIES = ['FANTASY', 'REAL', 'MAYBE_FUTURE'] as const;
export type Reality = (typeof REALITIES)[number];

export const ROLE_CHOICES = ['A', 'B', 'EITHER'] as const;
export type RoleChoice = (typeof ROLE_CHOICES)[number];

export const DECISION_LABEL: Record<Decision, string> = {
  WANT: 'Quero',
  MAYBE: 'Talvez',
  PASS: 'Passo',
};

export const INTENSITY_LABEL: Record<Intensity, string> = {
  OPEN: 'Toparia',
  YES: 'Quero',
  VERY: 'Quero muito',
};

export const REALITY_LABEL: Record<Reality, string> = {
  FANTASY: 'Só fantasia',
  REAL: 'Quero de verdade',
  MAYBE_FUTURE: 'Talvez no futuro',
};

export const REALITY_SHORT_LABEL: Record<Reality, string> = {
  FANTASY: 'Fantasia',
  REAL: 'Real',
  MAYBE_FUTURE: 'Futuro',
};

export const ROLE_CHOICE_LABEL: Record<RoleChoice, string> = {
  A: 'Primeiro papel',
  B: 'Segundo papel',
  EITHER: 'Tanto faz',
};

/** Corpo aceito em PUT /api/cards/:id/response. */
export const AnswerInputSchema = z.object({
  decision: z.enum(DECISIONS),
  intensity: z.enum(INTENSITIES).nullable().optional(),
  role: z.enum(ROLE_CHOICES).nullable().optional(),
  reality: z.enum(REALITIES),
});
export type AnswerInput = z.infer<typeof AnswerInputSchema>;

/** O que é cifrado em Response.payloadEnc. */
export const AnswerPayloadSchema = z.object({
  decision: z.enum(DECISIONS),
  intensity: z.enum(INTENSITIES).nullable(),
  role: z.enum(ROLE_CHOICES).nullable(),
  reality: z.enum(REALITIES),
});
export type AnswerPayload = z.infer<typeof AnswerPayloadSchema>;

export const SeedCardSchema = z.object({
  id: z
    .string()
    .regex(/^[a-z]{2}-\d{2}$/, 'id deve seguir o padrão ex-01, vo-02...'),
  cat: z.enum(CARD_CATEGORIES, {
    message: 'Categoria desconhecida no seed.',
  }),
  titulo: z.string().min(1).max(120),
  texto: z.string().min(20).max(800),
  papeis: z
    .union([
      z.null(),
      z.tuple([z.string().min(1).max(40), z.string().min(1).max(40)]),
    ])
    .refine(
      (p) => p === null || p[0].trim().toLowerCase() !== p[1].trim().toLowerCase(),
      'os dois papéis precisam ser diferentes',
    ),
});
export type SeedCard = z.infer<typeof SeedCardSchema>;

export const SeedFileSchema = z.array(SeedCardSchema);

export type ValidatedSeed = {
  cards: SeedCard[];
  categories: string[];
};

/**
 * Valida o seed inteiro. Falha alto (throw) com todos os problemas encontrados,
 * nunca importa parcialmente.
 */
export function validateSeed(raw: unknown): ValidatedSeed {
  const parsed = SeedFileSchema.safeParse(raw);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .slice(0, 10)
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ');
    throw new Error(`Seed inválido (${parsed.error.issues.length} problema(s)): ${detail}`);
  }

  const problems: string[] = [];
  const seen = new Set<string>();
  for (const card of parsed.data) {
    if (seen.has(card.id)) problems.push(`id duplicado: ${card.id}`);
    seen.add(card.id);
  }
  if (parsed.data.length !== 60) {
    problems.push(`o seed deve ter exatamente 60 cartas (tem ${parsed.data.length})`);
  }

  if (problems.length > 0) {
    throw new Error(`Seed inválido: ${problems.join('; ')}`);
  }

  const categories = [...new Set(parsed.data.map((c) => c.cat))];
  return { cards: parsed.data, categories };
}
