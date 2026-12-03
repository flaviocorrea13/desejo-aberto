import { pushKeyController } from '@/server/controllers/push';
import { contextFrom, handleRoute } from '@/server/http';

export async function GET(request: Request) {
  return handleRoute(async () => pushKeyController(await contextFrom(request)));
}
