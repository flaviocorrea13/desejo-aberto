export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
  }
}

type ApiOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  /** Por padrão, erros de sessão/PIN redirecionam. Desligue em fluxos de auth. */
  redirectOnAuthError?: boolean;
};

export async function apiFetch<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { method = 'GET', body, redirectOnAuthError = true } = options;

  const response = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  const parsed = payload as
    | { ok: true; data: T }
    | { ok: false; error: { code: string; message: string } }
    | null;

  if (!response.ok || !parsed || parsed.ok === false) {
    const code = parsed && parsed.ok === false ? parsed.error.code : 'NETWORK';
    const message =
      parsed && parsed.ok === false
        ? parsed.error.message
        : 'Não conseguimos falar com o servidor. Tente de novo.';

    if (redirectOnAuthError && typeof window !== 'undefined') {
      if (code === 'SESSION_REQUIRED') {
        window.location.assign('/entrar');
      } else if (code === 'PIN_REQUIRED') {
        window.location.assign('/desbloquear');
      }
    }

    throw new ApiClientError(message, code, response.status);
  }

  return parsed.data;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiClientError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return 'Algo deu errado. Tente de novo.';
}
