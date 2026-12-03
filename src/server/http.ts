import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import type { ApiBody } from '@/lib/api-types';
import { clientIpFromHeaders, type ControllerResult, type RequestContext } from './controllers/types';
import { cookieSecure, getEnv } from './env';
import { ApiError, badRequest, forbidden } from './errors';

export const SESSION_COOKIE = 'da_session';

export async function readSessionToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value ?? null;
}

export async function contextFrom(request: Request): Promise<RequestContext> {
  return {
    token: await readSessionToken(),
    ip: clientIpFromHeaders(request.headers),
  };
}

/**
 * CSRF de baixo custo: cookie SameSite=Strict + Origin conferido quando presente.
 * Content-Type JSON obrigatÃ³rio para corpos (form simples nÃ£o passa).
 */
export function assertSameOrigin(request: Request): void {
  const env = getEnv();
  if (!env.ENFORCE_ORIGIN_CHECK) return;
  const origin = request.headers.get('origin');
  if (!origin) return;
  const expected = new URL(env.APP_URL).origin;
  if (origin !== expected) throw forbidden('Origem nÃ£o permitida.');
}

export async function readJson(request: Request): Promise<unknown> {
  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    throw badRequest('Envie o corpo como application/json.');
  }
  try {
    return await request.json();
  } catch {
    throw badRequest('Corpo JSON invÃ¡lido.');
  }
}

function applySession(response: NextResponse, session: { token: string; expiresAt: Date }): void {
  response.cookies.set(SESSION_COOKIE, session.token, {
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: 'strict',
    path: '/',
    expires: session.expiresAt,
  });
}

function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE, '', {
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: 'strict',
    path: '/',
    maxAge: 0,
  });
}

function errorPayload(error: unknown): {
  status: number;
  body: ApiBody<never>;
  headers?: Record<string, string>;
} {
  if (error instanceof ApiError) {
    return {
      status: error.status,
      body: {
        ok: false,
        error: { code: error.code, message: error.message, details: error.details },
      },
      headers: error.retryAfterSeconds
        ? { 'retry-after': String(error.retryAfterSeconds) }
        : undefined,
    };
  }

  // Nunca logamos a mensagem crua: erros do Prisma podem conter valores.
  console.error('[api] erro inesperado:', error instanceof Error ? error.name : 'unknown');
  return {
    status: 500,
    body: { ok: false, error: { code: 'INTERNAL', message: 'Algo deu errado. Tente de novo.' } },
  };
}

export async function handleRoute<T>(
  fn: () => Promise<ControllerResult<T>>,
): Promise<NextResponse> {
  try {
    const result = await fn();
    const response = NextResponse.json(result.body, {
      status: result.status,
      headers: { 'cache-control': 'no-store', ...result.headers },
    });
    if (result.session) applySession(response, result.session);
    if (result.clearSession) clearSessionCookie(response);
    return response;
  } catch (error) {
    const { status, body, headers } = errorPayload(error);
    return NextResponse.json(body, {
      status,
      headers: { 'cache-control': 'no-store', ...headers },
    });
  }
}

