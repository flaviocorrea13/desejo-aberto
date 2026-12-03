import { RedefinirForm } from './redefinir-form';

export const metadata = { title: 'Criar novo PIN' };

export default async function RedefinirPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const params = await searchParams;
  const token = Array.isArray(params.token) ? params.token[0] : params.token;

  return <RedefinirForm token={token ?? ''} />;
}
