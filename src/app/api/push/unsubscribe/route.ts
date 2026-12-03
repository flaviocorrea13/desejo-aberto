import { unsubscribePushController } from '@/server/controllers/push';
import { assertSameOrigin, contextFrom, handleRoute, readJson } from '@/server/http';

export async function POST(request: Request) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    return unsubscribePushController(await contextFrom(request), await readJson(request));
  });
}
