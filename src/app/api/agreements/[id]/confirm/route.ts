import { confirmAgreementController } from '@/server/controllers/agreements';
import { assertSameOrigin, contextFrom, handleRoute } from '@/server/http';

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const { id } = await params;
    return confirmAgreementController(await contextFrom(request), id);
  });
}
