import { meController } from '@/server/controllers/auth';
import { contextFrom, handleRoute } from '@/server/http';

export async function GET(request: Request) {
  return handleRoute(async () => meController(await contextFrom(request)));
}
