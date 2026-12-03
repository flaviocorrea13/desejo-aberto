/**
 * Migração de dados: acordos em texto claro -> contentEnc cifrado.
 *
 * Roda DEPOIS de `prisma migrate deploy` (migration 0002). É idempotente:
 * só processa linhas com contentEnc NULL.
 *
 * Regra de status (decisão de produto):
 *  - se os dois membros aprovaram o próximo nível no modelo antigo -> CONFIRMED
 *  - qualquer outro caso -> DRAFT
 *  - PAUSED/ENDED são preservados
 *
 * Uso:
 *   npx tsx scripts/migrate-agreements.ts --dry-run   # só mostra o plano
 *   npx tsx scripts/migrate-agreements.ts             # grava
 */
import { existsSync } from 'node:fs';
import { encryptJson } from '../src/server/crypto';
import { getDb } from '../src/server/db';
import { agreementSlots } from '../src/lib/agreement';

if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

type LegacyRow = {
  id: string;
  coupleId: string;
  cardId: string | null;
  limits: string;
  rules: string;
  safeword: string;
  safewordGesture: string;
  aftercare: string;
  status: 'DRAFT' | 'CONFIRMED' | 'PAUSED' | 'ENDED';
  level: number;
  contentEnc: string | null;
};

type LegacyApproval = { agreementId: string; userId: string; level: number };
type MemberRow = { coupleId: string; userId: string };

export type LegacyPlan = {
  content: {
    limits: string;
    rules: string;
    protectionHealth: string;
    safeword: string;
    safewordGesture: string;
    aftercare: string;
  };
  status: 'DRAFT' | 'CONFIRMED' | 'PAUSED' | 'ENDED';
  confirmedByAUserId: string | null;
  confirmedByBUserId: string | null;
};

/** Função pura, testada em tests/unit/agreement-migration.test.ts. */
export function planLegacyAgreement(
  row: Pick<
    LegacyRow,
    'limits' | 'rules' | 'safeword' | 'safewordGesture' | 'aftercare' | 'status' | 'level'
  >,
  approvals: LegacyApproval[],
  memberIds: string[],
): LegacyPlan {
  const { aId, bId } = agreementSlots(memberIds);
  const nextLevel = row.level + 1;
  const approved = new Set(
    approvals.filter((a) => a.level === nextLevel).map((a) => a.userId),
  );
  const bothApproved = Boolean(aId && bId && approved.has(aId) && approved.has(bId));

  const status: LegacyPlan['status'] =
    row.status === 'ENDED'
      ? 'ENDED'
      : row.status === 'PAUSED'
        ? 'PAUSED'
        : bothApproved
          ? 'CONFIRMED'
          : 'DRAFT';

  return {
    content: {
      limits: row.limits,
      rules: row.rules,
      // O modelo antigo não tinha campo próprio de proteção/saúde.
      protectionHealth: '',
      safeword: row.safeword,
      safewordGesture: row.safewordGesture,
      aftercare: row.aftercare,
    },
    status,
    confirmedByAUserId: bothApproved ? aId : null,
    confirmedByBUserId: bothApproved ? bId : null,
  };
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  const db = getDb();

  const rows = await db.$queryRaw<LegacyRow[]>`
    SELECT "id", "coupleId", "cardId", "limits", "rules", "safeword",
           "safewordGesture", "aftercare", "status", "level", "contentEnc"
    FROM "Agreement"
    WHERE "contentEnc" IS NULL
  `;

  if (rows.length === 0) {
    console.log('Nenhum acordo legado para migrar.');
    return;
  }

  const approvals = await db.$queryRaw<LegacyApproval[]>`
    SELECT "agreementId", "userId", "level" FROM "AgreementLevelApproval"
  `;
  const members = await db.$queryRaw<MemberRow[]>`
    SELECT "coupleId", "id" AS "userId" FROM "User" WHERE "coupleId" IS NOT NULL
  `;

  let confirmed = 0;
  let migrated = 0;

  for (const row of rows) {
    const memberIds = members
      .filter((m) => m.coupleId === row.coupleId)
      .map((m) => m.userId);
    const plan = planLegacyAgreement(
      row,
      approvals.filter((a) => a.agreementId === row.id),
      memberIds,
    );

    if (plan.status === 'CONFIRMED') confirmed += 1;

    if (!dryRun) {
      const encrypted = encryptJson(plan.content);
      const now = new Date();
      await db.$executeRaw`
        UPDATE "Agreement"
        SET "contentEnc" = ${encrypted.payloadEnc},
            "keyVersion" = ${encrypted.keyVersion},
            "status" = ${plan.status}::"AgreementStatus",
            "confirmedByAUserId" = ${plan.confirmedByAUserId},
            "confirmedAAt" = ${plan.confirmedByAUserId ? now : null},
            "confirmedByBUserId" = ${plan.confirmedByBUserId},
            "confirmedBAt" = ${plan.confirmedByBUserId ? now : null}
        WHERE "id" = ${row.id} AND "contentEnc" IS NULL
      `;
      migrated += 1;
    }
  }

  const prefix = dryRun ? '[dry-run] ' : '';
  console.log(
    `${prefix}Acordos legados: ${rows.length}; confirmados: ${confirmed}; gravados: ${migrated}.`,
  );
  console.log(
    'As colunas antigas de Agreement e a tabela AgreementLevelApproval foram mantidas; ' +
      'a remoção fica para uma migração futura.',
  );
}

if (process.argv[1]?.endsWith('migrate-agreements.ts')) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Falha na migração de acordos:', err instanceof Error ? err.message : 'erro');
      process.exit(1);
    });
}
