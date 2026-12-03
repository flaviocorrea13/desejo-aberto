export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly retryAfterSeconds?: number;

  constructor(
    status: number,
    code: string,
    message: string,
    options: { details?: unknown; retryAfterSeconds?: number } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = options.details;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

export const badRequest = (message: string, details?: unknown) =>
  new ApiError(400, 'BAD_REQUEST', message, { details });

export const validationFailed = (details: unknown) =>
  new ApiError(400, 'VALIDATION_FAILED', 'Confira os campos e tente de novo.', { details });

export const unauthorized = (message = 'Entre novamente.', code = 'SESSION_REQUIRED') =>
  new ApiError(401, code, message);

export const pinRequired = (message = 'Digite seu PIN para continuar.') =>
  new ApiError(401, 'PIN_REQUIRED', message);

export const invalidCredentials = () =>
  new ApiError(401, 'INVALID_CREDENTIALS', 'E-mail ou PIN inválidos.');

export const forbidden = (message = 'Você não pode fazer isso.') =>
  new ApiError(403, 'FORBIDDEN', message);

export const notFound = (message = 'Não encontrado.') =>
  new ApiError(404, 'NOT_FOUND', message);

export const conflict = (message: string, code = 'CONFLICT') =>
  new ApiError(409, code, message);

export const tooManyRequests = (retryAfterSeconds: number) =>
  new ApiError(
    429,
    'RATE_LIMITED',
    'Muitas tentativas. Aguarde alguns minutos e tente de novo.',
    { retryAfterSeconds },
  );
