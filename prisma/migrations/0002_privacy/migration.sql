-- Migração 0002: privacidade (termos, auditoria, acordo cifrado, cartas ativas)
-- Não destrutiva: colunas antigas de Agreement e a tabela AgreementLevelApproval
-- permanecem no banco até uma limpeza futura; a migração de dados roda no script
-- scripts/migrate-agreements.ts depois de `prisma migrate deploy`.

-- 1. Termos aceitos pelo usuário
ALTER TABLE "User" ADD COLUMN "termsAcceptedAt" TIMESTAMP(3);

-- 2. Carta ativa/inativa (em vez de apagar cartas fora do seed)
ALTER TABLE "Card" ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true;

-- 3. Novo ciclo do acordo: DRAFT -> CONFIRMED, com pausa/encerramento
ALTER TYPE "AgreementStatus" RENAME TO "AgreementStatus_old";
CREATE TYPE "AgreementStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'PAUSED', 'ENDED');
ALTER TABLE "Agreement" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Agreement" ALTER COLUMN "status" TYPE "AgreementStatus" USING (
  CASE "status"::text
    WHEN 'PAUSED' THEN 'PAUSED'
    WHEN 'ENDED' THEN 'ENDED'
    ELSE 'DRAFT'
  END
)::"AgreementStatus";
ALTER TABLE "Agreement" ALTER COLUMN "status" SET DEFAULT 'DRAFT';
DROP TYPE "AgreementStatus_old";

-- 4. Conteúdo cifrado e confirmação dupla
ALTER TABLE "Agreement" ADD COLUMN "contentEnc" TEXT;
ALTER TABLE "Agreement" ADD COLUMN "keyVersion" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Agreement" ADD COLUMN "confirmedByAUserId" TEXT;
ALTER TABLE "Agreement" ADD COLUMN "confirmedAAt" TIMESTAMP(3);
ALTER TABLE "Agreement" ADD COLUMN "confirmedByBUserId" TEXT;
ALTER TABLE "Agreement" ADD COLUMN "confirmedBAt" TIMESTAMP(3);

ALTER TABLE "Agreement"
  ADD CONSTRAINT "Agreement_confirmedByAUserId_fkey"
  FOREIGN KEY ("confirmedByAUserId") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Agreement"
  ADD CONSTRAINT "Agreement_confirmedByBUserId_fkey"
  FOREIGN KEY ("confirmedByBUserId") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- 5. Auditoria sem dados sensíveis
CREATE TYPE "AuditEventType" AS ENUM (
  'LOGIN',
  'PIN_LOCKED',
  'INVITE_CREATED',
  'PARTNER_JOINED',
  'ACCOUNT_DELETED'
);

CREATE TABLE "AuditEvent" (
  "id" TEXT NOT NULL,
  "userId" TEXT,
  "type" "AuditEventType" NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AuditEvent_userId_idx" ON "AuditEvent"("userId");
CREATE INDEX "AuditEvent_createdAt_idx" ON "AuditEvent"("createdAt");

ALTER TABLE "AuditEvent"
  ADD CONSTRAINT "AuditEvent_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
