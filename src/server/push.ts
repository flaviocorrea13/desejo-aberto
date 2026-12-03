import webpush from 'web-push';
import { getDb } from './db';
import { getEnv } from './env';

let configured = false;

function configure(): boolean {
  if (configured) return true;
  const env = getEnv();
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return false;
  try {
    webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
    configured = true;
    return true;
  } catch {
    return false;
  }
}

export function pushEnabled(): boolean {
  return configure();
}

/**
 * Notificação deliberadamente genérica: na tela bloqueada ninguém descobre
 * qual fantasia ou qual resposta gerou o aviso.
 */
const DISCREET_PAYLOAD = JSON.stringify({
  title: 'Desejo Aberto',
  body: 'Tem novidade no espaço de vocês.',
  url: '/app/matches',
  tag: 'desejo-aberto',
  renotify: false,
});

export async function notifyCategoryReveal(userIds: string[]): Promise<void> {
  if (!configure() || userIds.length === 0) return;
  const db = getDb();

  const subscriptions = await db.pushSubscription.findMany({
    where: { userId: { in: userIds } },
  });

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          DISCREET_PAYLOAD,
          { TTL: 60 * 60 },
        );
        void db.pushSubscription
          .update({ where: { id: sub.id }, data: { lastUsedAt: new Date() } })
          .catch(() => undefined);
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          // Inscrição morta: remove sem registrar detalhes.
          await db.pushSubscription.delete({ where: { id: sub.id } }).catch(() => undefined);
        }
      }
    }),
  );
}
