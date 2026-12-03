import { updateCoupleStatusController } from '@/server/controllers/couple';
import { assertSameOrigin, contextFrom, handleRoute, readJson } from '@/server/http';

export async function POST(request: Request) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    return updateCoupleStatusController(await contextFrom(request), await readJson(request));
  });
}
