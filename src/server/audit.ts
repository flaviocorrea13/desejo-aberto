import type { AuditEventType } from '@prisma/client';
import { getDb } from './db';

export const AUDIT_RETENTION_DAYS = 90;

/**
 * Auditoria mínima, sem dado sensível: só quem (userId), o tipo e quando.
 * Nunca registra cardId, decisão, papel, realidade, IP ou payload.
 * Falha de auditoria nunca derruba a operação principal.
 */
export async function recordAudit(
  userId: string | null,
  type: AuditEventType,
): Promise<void> {
  try {
    const db = getDb();
    await db.auditEvent.create({ data: { userId, type } });
    if (Math.random() < 0.02) {
      await pruneAuditEvents();
    }
  } catch {
    // silencioso de propósito: não logar o erro aqui (poderia conter userId).
  }
}

export async function pruneAuditEvents(days = AUDIT_RETENTION_DAYS): Promise<number> {
  const db = getDb();
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const result = await db.auditEvent.deleteMany({ where: { createdAt: { lt: cutoff } } });
  return result.count;
}
