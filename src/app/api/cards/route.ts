import { listCardsController } from '@/server/controllers/cards';
import { contextFrom, handleRoute } from '@/server/http';

export async function GET(request: Request) {
  return handleRoute(async () => listCardsController(await contextFrom(request)));
}
