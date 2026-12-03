import { existsSync, readFileSync } from 'node:fs';
import { validateSeed } from '../src/lib/cards';
import { getDb } from '../src/server/db';

if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

async function main(): Promise<void> {
  const rawText = readFileSync(new URL('../seed/cards.seed.json', import.meta.url), 'utf8');
  // Tolera BOM (Windows) sem quebrar o JSON.parse.
  const raw: unknown = JSON.parse(rawText.replace(/^\uFEFF/, ''));

  const { cards, categories } = validateSeed(raw);
  console.info(`Seed válido: ${cards.length} cartas, ${categories.length} categorias.`);

  const db = getDb();

  await db.$transaction(async (tx) => {
    for (const [index, card] of cards.entries()) {
      const roles = card.papeis ?? [];
      await tx.card.upsert({
        where: { id: card.id },
        create: {
          id: card.id,
          category: card.cat,
          title: card.titulo,
          text: card.texto,
          roles,
          order: index,
          active: true,
        },
        update: {
          category: card.cat,
          title: card.titulo,
          text: card.texto,
          roles,
          order: index,
          active: true,
        },
      });
    }

    // Cartas fora do seed ficam inativas (não são apagadas; respostas antigas
    // continuam válidas e a categoria deixa de contar a carta).
    const deactivated = await tx.card.updateMany({
      where: { id: { notIn: cards.map((c) => c.id) } },
      data: { active: false },
    });
    if (deactivated.count > 0) {
      console.info(`Desativadas ${deactivated.count} cartas fora do seed.`);
    }
  });

  await db.$disconnect();
  console.info('Catálogo importado com sucesso.');
}

main().catch((err) => {
  console.error('Falha ao importar o seed:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
