import { deleteAccountController } from '@/server/controllers/account';
import { assertSameOrigin, contextFrom, handleRoute, readJson } from '@/server/http';

export async function DELETE(request: Request) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    return deleteAccountController(await contextFrom(request), await readJson(request));
  });
}
