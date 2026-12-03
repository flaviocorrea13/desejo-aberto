import { getDb } from '@/server/db';

export async function GET(): Promise<Response> {
  try {
    await getDb().$queryRaw`SELECT 1`;
    return Response.json({
      ok: true,
      data: { ok: true, service: 'desejo-aberto', time: new Date().toISOString() },
    });
  } catch {
    return Response.json(
      { ok: false, error: { code: 'DB_UNAVAILABLE', message: 'Banco indisponível.' } },
      { status: 503 },
    );
  }
}
