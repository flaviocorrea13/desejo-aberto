import type { z } from 'zod';
import type { ApiBody } from '@/lib/api-types';
import { validationFailed } from '../errors';

export type RequestContext = {
  token: string | null;
  /** IP só para rate limit; nunca é persistido junto de dados sensíveis. */
  ip: string;
};

export type ControllerResult<T> = {
  status: number;
  body: ApiBody<T>;
  /** Quando presente, a rota define o cookie de sessão. */
  session?: { token: string; expiresAt: Date };
  clearSession?: boolean;
  headers?: Record<string, string>;
};

export function okResult<T>(
  data: T,
  extra: Omit<ControllerResult<T>, 'status' | 'body'> = {},
): ControllerResult<T> {
  return { status: 200, body: { ok: true, data }, ...extra };
}

export function createdResult<T>(
  data: T,
  extra: Omit<ControllerResult<T>, 'status' | 'body'> = {},
): ControllerResult<T> {
  return { status: 201, body: { ok: true, data }, ...extra };
}

export function parseBody<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw validationFailed(
      parsed.error.issues.map((issue) => ({
        field: issue.path.join('.') || '(corpo)',
        message: issue.message,
      })),
    );
  }
  return parsed.data;
}

export function clientIpFromHeaders(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]!.trim();
  return headers.get('x-real-ip') ?? 'unknown';
}
