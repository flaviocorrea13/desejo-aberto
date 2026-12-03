import { z } from 'zod';
import type { User } from '@prisma/client';
import {
  changePin,
  createPinResetLink,
  loadCoupleForUser,
  loginUser,
  registerUser,
  requireAuth,
  resetPinWithToken,
  resolveSession,
  revokeSession,
  unlockWithPin,
} from '../auth';
import { tooManyRequests, unauthorized } from '../errors';
import { buildPinResetEmail, resetLinkFor, sendMail } from '../mail';
import { consumeRateLimit } from '../rate-limit';
import { sha256 } from '../crypto';
import { toCoupleSummary, toMe } from '../serializers';
import {
  createdResult,
  okResult,
  parseBody,
  type ControllerResult,
  type RequestContext,
} from './types';

const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(5)
  .max(254)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Informe um e-mail válido.');

const PinSchema = z.string().regex(/^\d{6}$/, 'O PIN precisa ter 6 dígitos.');

const RegisterSchema = z.object({
  email: EmailSchema,
  pin: PinSchema,
  ageConfirmed: z.literal(true, {
    message: 'É necessário confirmar que você tem 18 anos ou mais.',
  }),
  termsAccepted: z.literal(true, {
    message: 'É necessário aceitar os termos e a política de privacidade.',
  }),
});

const LoginSchema = z.object({ email: EmailSchema, pin: PinSchema });

const MagicLinkSchema = z.object({ email: EmailSchema });

const ResetSchema = z.object({
  token: z.string().min(20).max(200),
  pin: PinSchema,
});

const ChangePinSchema = z.object({ currentPin: PinSchema, newPin: PinSchema });

type SessionDTO = { user: ReturnType<typeof toMe>; unlockedUntil: string };

async function coupleSummaryFor(userId: string) {
  const couple = await loadCoupleForUser(userId);
  return couple ? toCoupleSummary(couple) : null;
}

function sessionPayload(
  user: User,
  couple: Awaited<ReturnType<typeof coupleSummaryFor>>,
  unlockedUntil: Date,
): SessionDTO {
  return {
    user: toMe(user, couple),
    unlockedUntil: unlockedUntil.toISOString(),
  };
}

export async function registerController(
  ctx: RequestContext,
  input: unknown,
): Promise<ControllerResult<SessionDTO>> {
  const limit = await consumeRateLimit(`register:${ctx.ip}`, 10, 3600);
  if (!limit.allowed) throw tooManyRequests(limit.retryAfterSeconds);

  const data = parseBody(RegisterSchema, input);
  const { user, token, expiresAt, unlockedUntil } = await registerUser(data);

  return createdResult(sessionPayload(user, null, unlockedUntil), {
    session: { token, expiresAt },
  });
}

export async function loginController(
  ctx: RequestContext,
  input: unknown,
): Promise<ControllerResult<SessionDTO>> {
  const data = parseBody(LoginSchema, input);
  const limit = await consumeRateLimit(`login:${ctx.ip}:${sha256(data.email)}`, 20, 900);
  if (!limit.allowed) throw tooManyRequests(limit.retryAfterSeconds);

  const { user, token, expiresAt, unlockedUntil } = await loginUser(data);
  const couple = await coupleSummaryFor(user.id);

  return okResult(sessionPayload(user, couple, unlockedUntil), {
    session: { token, expiresAt },
  });
}

export async function meController(ctx: RequestContext): Promise<ControllerResult<Me>> {
  const { user } = await requireAuth(ctx.token);
  return okResult(toMe(user, await coupleSummaryFor(user.id)));
}

type Me = ReturnType<typeof toMe>;

export async function unlockController(
  ctx: RequestContext,
  input: unknown,
): Promise<ControllerResult<{ unlockedUntil: string }>> {
  const limit = await consumeRateLimit(`unlock:${ctx.ip}`, 30, 900);
  if (!limit.allowed) throw tooManyRequests(limit.retryAfterSeconds);

  const data = parseBody(z.object({ pin: PinSchema }), input);
  const { unlockedUntil } = await unlockWithPin(ctx.token, data.pin);
  return okResult({ unlockedUntil: unlockedUntil.toISOString() });
}

export async function logoutController(
  ctx: RequestContext,
): Promise<ControllerResult<{ loggedOut: true }>> {
  const session = await resolveSession(ctx.token);
  if (session) await revokeSession(session.id);
  return okResult({ loggedOut: true } as const, { clearSession: true });
}

export async function requestPinResetController(
  ctx: RequestContext,
  input: unknown,
): Promise<ControllerResult<{ sent: true }>> {
  const data = parseBody(MagicLinkSchema, input);

  const byIp = await consumeRateLimit(`magic-ip:${ctx.ip}`, 5, 3600);
  const byEmail = await consumeRateLimit(`magic-email:${sha256(data.email)}`, 3, 3600);
  if (!byIp.allowed || !byEmail.allowed) {
    throw tooManyRequests(byIp.retryAfterSeconds || byEmail.retryAfterSeconds);
  }

  const created = await createPinResetLink(data.email);
  if (created) {
    const link = resetLinkFor(created.token);
    const email = buildPinResetEmail(link);
    // Falha de e-mail não revela se a conta existe: resposta é sempre igual.
    await sendMail({ to: created.user.email, ...email });
  }

  return okResult({ sent: true } as const);
}

export async function resetPinController(
  ctx: RequestContext,
  input: unknown,
): Promise<ControllerResult<{ reset: true }>> {
  const limit = await consumeRateLimit(`reset:${ctx.ip}`, 10, 3600);
  if (!limit.allowed) throw tooManyRequests(limit.retryAfterSeconds);

  const data = parseBody(ResetSchema, input);
  await resetPinWithToken(data.token, data.pin);
  return okResult({ reset: true } as const, { clearSession: true });
}

export async function changePinController(
  ctx: RequestContext,
  input: unknown,
): Promise<ControllerResult<{ changed: true }>> {
  const auth = await requireAuth(ctx.token);
  const data = parseBody(ChangePinSchema, input);
  await changePin(auth, data);
  return okResult({ changed: true } as const);
}

/** Usado apenas para padronizar o 401 de sessão ausente em telas. */
export function sessionRequired(): never {
  throw unauthorized();
}
