import { createCoupleController } from '@/server/controllers/couple';
import { assertSameOrigin, contextFrom, handleRoute } from '@/server/http';

export async function POST(request: Request) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    return createCoupleController(await contextFrom(request));
  });
}
