import { getDb } from './db';

export type RateLimitResult = { allowed: boolean; retryAfterSeconds: number };

/**
 * Janela fixa atômica em Postgres. Sem Redis no MVP, e o volume é baixo.
 * A chave nunca contém o PIN nem o token — só e-mail/IP/ação.
 */
export async function consumeRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const db = getDb();
  const resetAt = new Date(Date.now() + windowSeconds * 1000);

  const rows = await db.$queryRaw<Array<{ count: number; resetAt: Date }>>`
    INSERT INTO "RateLimit" ("key", "count", "resetAt", "updatedAt")
    VALUES (${key}, 1, ${resetAt}, now())
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."resetAt" <= now() THEN 1 ELSE "RateLimit"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimit"."resetAt" <= now() THEN ${resetAt} ELSE "RateLimit"."resetAt" END,
      "updatedAt" = now()
    RETURNING "count", "resetAt"
  `;

  const row = rows[0];
  if (!row) return { allowed: true, retryAfterSeconds: 0 };

  const allowed = row.count <= limit;
  const retryAfterSeconds = Math.max(
    0,
    Math.ceil((new Date(row.resetAt).getTime() - Date.now()) / 1000),
  );
  return { allowed, retryAfterSeconds: allowed ? 0 : retryAfterSeconds };
}

/** Limpeza oportunista de janelas velhas (chamada esporádica). */
export async function pruneRateLimits(): Promise<void> {
  const db = getDb();
  await db.rateLimit.deleteMany({ where: { resetAt: { lt: new Date(Date.now() - 86_400_000) } } });
}
