import { z } from 'zod';
import { recordAudit } from '../audit';
import { requireAuth } from '../auth';
import { getDb } from '../db';
import { okResult, parseBody, type ControllerResult, type RequestContext } from './types';

const DeleteSchema = z.object({
  confirm: z.literal('APAGAR', {
    message: 'Digite APAGAR para confirmar a exclusão.',
  }),
});

/**
 * LGPD: apaga os dados do usuário e os dados compartilhados do casal
 * (matches, acordos, convites). A conta do par e as respostas dele continuam
 * existindo; o casal passa a ENDED. "Encerrar" sem apagar é outra ação.
 */
export async function deleteAccountController(
  ctx: RequestContext,
  input: unknown,
): Promise<ControllerResult<{ deleted: true }>> {
  const auth = await requireAuth(ctx.token);
  parseBody(DeleteSchema, input);

  const db = getDb();
  await recordAudit(auth.user.id, 'ACCOUNT_DELETED');

  await db.$transaction(async (tx) => {
    const fresh = await tx.user.findUnique({
      where: { id: auth.user.id },
      select: { coupleId: true },
    });

    if (fresh?.coupleId) {
      const coupleId = fresh.coupleId;
      await tx.$queryRaw`SELECT id FROM "Couple" WHERE id = ${coupleId} FOR UPDATE`;

      await tx.match.deleteMany({ where: { coupleId } });
      await tx.agreement.deleteMany({ where: { coupleId } });
      await tx.invite.deleteMany({ where: { coupleId } });

      await tx.couple.update({
        where: { id: coupleId },
        data: {
          status: 'ENDED',
          endedAt: new Date(),
          endedByUserId: auth.user.id,
        },
      });
    }

    // Cascata remove sessões, magic links, push, respostas e confirmações
    // do próprio usuário. As respostas do par não são tocadas.
    await tx.user.delete({ where: { id: auth.user.id } });
  });

  return okResult({ deleted: true } as const, { clearSession: true });
}
