import { z } from 'zod';
import type { PushKeyView } from '@/lib/api-types';
import { requireAuth } from '../auth';
import { getDb } from '../db';
import { getEnv } from '../env';
import { pushEnabled } from '../push';
import { okResult, parseBody, type ControllerResult, type RequestContext } from './types';

const SubscribeSchema = z.object({
  endpoint: z.string().min(10).max(2000),
  keys: z.object({
    p256dh: z.string().min(10).max(500),
    auth: z.string().min(5).max(200),
  }),
});

const UnsubscribeSchema = z.object({ endpoint: z.string().min(10).max(2000) });

export async function pushKeyController(
  ctx: RequestContext,
): Promise<ControllerResult<PushKeyView>> {
  await requireAuth(ctx.token);
  const env = getEnv();
  const enabled = pushEnabled() && Boolean(env.VAPID_PUBLIC_KEY);
  return okResult({
    enabled,
    publicKey: enabled ? env.VAPID_PUBLIC_KEY : null,
  });
}

export async function subscribePushController(
  ctx: RequestContext,
  input: unknown,
): Promise<ControllerResult<{ subscribed: true }>> {
  const auth = await requireAuth(ctx.token);
  const data = parseBody(SubscribeSchema, input);
  const db = getDb();

  await db.pushSubscription.upsert({
    where: { endpoint: data.endpoint },
    create: {
      userId: auth.user.id,
      endpoint: data.endpoint,
      p256dh: data.keys.p256dh,
      auth: data.keys.auth,
    },
    update: {
      userId: auth.user.id,
      p256dh: data.keys.p256dh,
      auth: data.keys.auth,
      lastUsedAt: new Date(),
    },
  });

  return okResult({ subscribed: true } as const);
}

export async function unsubscribePushController(
  ctx: RequestContext,
  input: unknown,
): Promise<ControllerResult<{ unsubscribed: true }>> {
  const auth = await requireAuth(ctx.token);
  const data = parseBody(UnsubscribeSchema, input);
  const db = getDb();

  await db.pushSubscription.deleteMany({
    where: { userId: auth.user.id, endpoint: data.endpoint },
  });

  return okResult({ unsubscribed: true } as const);
}
