import { progressController } from '@/server/controllers/progress';
import { contextFrom, handleRoute } from '@/server/http';

export async function GET(request: Request) {
  return handleRoute(async () => progressController(await contextFrom(request)));
}
