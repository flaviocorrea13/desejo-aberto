import { getMatchController } from '@/server/controllers/matches';
import { contextFrom, handleRoute } from '@/server/http';

type Params = { params: Promise<{ cardId: string }> };

export async function GET(request: Request, { params }: Params) {
  return handleRoute(async () => {
    const { cardId } = await params;
    return getMatchController(await contextFrom(request), cardId);
  });
}
