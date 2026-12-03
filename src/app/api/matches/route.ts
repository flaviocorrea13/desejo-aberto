import { listMatchesController } from '@/server/controllers/matches';
import { contextFrom, handleRoute } from '@/server/http';

export async function GET(request: Request) {
  return handleRoute(async () => listMatchesController(await contextFrom(request)));
}
