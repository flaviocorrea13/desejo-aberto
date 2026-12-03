import { z } from 'zod';

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL é obrigatória'),
    APP_URL: z.string().min(1).default('http://localhost:3000'),
    // Nome canônico.
    FIELD_ENCRYPTION_KEY: z.string().optional().default(''),
    // Alias depreciado, mantido para não quebrar deploys existentes.
    RESPONSE_ENC_KEY: z.string().optional().default(''),
    RESEND_API_KEY: z.string().optional().default(''),
    MAIL_FROM: z.string().optional().default('Desejo Aberto <nao-responda@localhost>'),
    VAPID_PUBLIC_KEY: z.string().optional().default(''),
    VAPID_PRIVATE_KEY: z.string().optional().default(''),
    VAPID_SUBJECT: z.string().optional().default('mailto:contato@localhost'),
    ENFORCE_ORIGIN_CHECK: z
      .string()
      .optional()
      .default('true')
      .transform((v) => v !== 'false'),
    COOKIE_SECURE: z
      .string()
      .optional()
      .transform((v) => (v === undefined ? undefined : v === 'true')),
    RUN_SEED_ON_START: z
      .string()
      .optional()
      .default('false')
      .transform((v) => v === 'true'),
  })
  .superRefine((env, ctx) => {
    if (!env.FIELD_ENCRYPTION_KEY && !env.RESPONSE_ENC_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['FIELD_ENCRYPTION_KEY'],
        message: 'Defina FIELD_ENCRYPTION_KEY (ou o alias RESPONSE_ENC_KEY).',
      });
    }
  });

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | null = null;

export function getEnv(): Env {
  if (cached) return cached;
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Configuração de ambiente inválida: ${detail}`);
  }
  cached = parsed.data;
  return cached;
}

/** Apenas para testes: permite trocar o ambiente entre arquivos. */
export function resetEnvCache(): void {
  cached = null;
}

export function appUrl(): string {
  return getEnv().APP_URL.replace(/\/+$/, '');
}

export function isProduction(): boolean {
  return getEnv().NODE_ENV === 'production';
}

/**
 * Cookie Secure: ligado por padrão em produção. Só desligue para rodar o
 * container localmente em HTTP (docker-compose.yml faz isso). Nunca em produção.
 */
export function cookieSecure(): boolean {
  return getEnv().COOKIE_SECURE ?? isProduction();
}

/** Nome canônico com fallback para o alias antigo. */
export function encryptionKeyRaw(): string {
  const env = getEnv();
  if (env.FIELD_ENCRYPTION_KEY) return env.FIELD_ENCRYPTION_KEY;
  return env.RESPONSE_ENC_KEY;
}
