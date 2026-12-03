import { deleteResponseController, putResponseController } from '@/server/controllers/cards';
import { assertSameOrigin, contextFrom, handleRoute, readJson } from '@/server/http';

type Params = { params: Promise<{ cardId: string }> };

export async function PUT(request: Request, { params }: Params) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const { cardId } = await params;
    return putResponseController(await contextFrom(request), cardId, await readJson(request));
  });
}

export async function DELETE(request: Request, { params }: Params) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const { cardId } = await params;
    return deleteResponseController(await contextFrom(request), cardId);
  });
}
