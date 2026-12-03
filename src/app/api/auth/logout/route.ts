import { logoutController } from '@/server/controllers/auth';
import { assertSameOrigin, contextFrom, handleRoute } from '@/server/http';

export async function POST(request: Request) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    return logoutController(await contextFrom(request));
  });
}
