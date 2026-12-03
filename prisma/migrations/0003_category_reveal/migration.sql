-- Migração 0003: liberação de matches por categoria e casal PENDING
-- Aditiva. Categorias já completas em dados antigos são materializadas na
-- primeira leitura (backfill em src/server/reveal.ts).

-- 1. CoupleStatus ganha PENDING (casal criado, aguardando a segunda pessoa)
ALTER TYPE "CoupleStatus" RENAME TO "CoupleStatus_old";
CREATE TYPE "CoupleStatus" AS ENUM ('PENDING', 'ACTIVE', 'PAUSED', 'ENDED');
ALTER TABLE "Couple" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Couple" ALTER COLUMN "status" TYPE "CoupleStatus" USING ("status"::text)::"CoupleStatus";
ALTER TABLE "Couple" ALTER COLUMN "status" SET DEFAULT 'PENDING';
DROP TYPE "CoupleStatus_old";

-- 2. Uma linha por categoria já revelada. Nunca é apagada por mudança de resposta.
CREATE TABLE "CategoryReveal" (
  "id" TEXT NOT NULL,
  "coupleId" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "revealedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CategoryReveal_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CategoryReveal_coupleId_category_key"
  ON "CategoryReveal"("coupleId", "category");
CREATE INDEX "CategoryReveal_coupleId_idx" ON "CategoryReveal"("coupleId");

ALTER TABLE "CategoryReveal"
  ADD CONSTRAINT "CategoryReveal_coupleId_fkey"
  FOREIGN KEY ("coupleId") REFERENCES "Couple"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
