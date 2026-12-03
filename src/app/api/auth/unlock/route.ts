import { unlockController } from '@/server/controllers/auth';
import { assertSameOrigin, contextFrom, handleRoute, readJson } from '@/server/http';

export async function POST(request: Request) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    return unlockController(await contextFrom(request), await readJson(request));
  });
}
