import { updateAgreementStatusController } from '@/server/controllers/agreements';
import { assertSameOrigin, contextFrom, handleRoute, readJson } from '@/server/http';

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const { id } = await params;
    return updateAgreementStatusController(
      await contextFrom(request),
      id,
      await readJson(request),
    );
  });
}
