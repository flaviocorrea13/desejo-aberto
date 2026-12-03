import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { getEnv } from './env';

const globalForPrisma = globalThis as unknown as {
  __desejoPrisma?: PrismaClient;
};

/**
 * Cliente único por processo. Instanciado de forma preguiçosa para que o build
 * do Next (e os testes) possam definir o ambiente antes da primeira conexão.
 */
export function getDb(): PrismaClient {
  if (globalForPrisma.__desejoPrisma) return globalForPrisma.__desejoPrisma;

  const env = getEnv();
  const adapter = new PrismaPg({
    connectionString: env.DATABASE_URL,
    max: 10,
  });
  const client = new PrismaClient({
    adapter,
    // Sem log de query/erro do Prisma: mensagens podem carregar detalhes de
    // parâmetros. Erros inesperados são logados pelo handler HTTP só pelo nome.
    log: [],
  });

  globalForPrisma.__desejoPrisma = client;
  return client;
}

export async function disconnectDb(): Promise<void> {
  if (globalForPrisma.__desejoPrisma) {
    await globalForPrisma.__desejoPrisma.$disconnect();
    globalForPrisma.__desejoPrisma = undefined;
  }
}
