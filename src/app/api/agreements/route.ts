import {
  getAgreementController,
  upsertAgreementController,
} from '@/server/controllers/agreements';
import { assertSameOrigin, contextFrom, handleRoute, readJson } from '@/server/http';

function scopeFrom(request: Request): string | null {
  const cardId = new URL(request.url).searchParams.get('cardId');
  return cardId && cardId.length > 0 ? cardId : null;
}

export async function GET(request: Request) {
  return handleRoute(async () =>
    getAgreementController(await contextFrom(request), scopeFrom(request)),
  );
}

export async function PUT(request: Request) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    return upsertAgreementController(
      await contextFrom(request),
      scopeFrom(request),
      await readJson(request),
    );
  });
}
