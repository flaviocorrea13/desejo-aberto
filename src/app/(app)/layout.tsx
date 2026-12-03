import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { AppNav } from '@/components/AppNav';
import { Brand } from '@/components/Brand';
import { Badge } from '@/components/ui';
import { loadCoupleForUser, resolveSession } from '@/server/auth';
import { getDb } from '@/server/db';
import { SESSION_COOKIE } from '@/server/http';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value ?? null;
  const session = await resolveSession(token);

  if (!session) redirect('/entrar');
  if (session.unlockedUntil.getTime() <= Date.now()) redirect('/desbloquear');

  const couple = await loadCoupleForUser(session.user.id);
  let matchCount = 0;
  if (couple && couple.status === 'ACTIVE') {
    matchCount = await getDb().match.count({ where: { coupleId: couple.id } });
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-4 pb-24 pt-5 sm:px-6 sm:pb-10">
      <header className="flex items-center justify-between gap-4">
        <Brand />
        <div className="flex items-center gap-2">
          {couple ? (
            <Badge
              tone={
                couple.status === 'ACTIVE'
                  ? 'green'
                  : couple.status === 'PENDING'
                    ? 'rose'
                    : 'gold'
              }
            >
              {couple.status === 'ACTIVE'
                ? 'ativo'
                : couple.status === 'PENDING'
                  ? 'aguardando par'
                  : couple.status === 'PAUSED'
                    ? 'pausado'
                    : 'encerrado'}
            </Badge>
          ) : (
            <Badge tone="neutral">sem espaço</Badge>
          )}
        </div>
      </header>

      <AppNav matchCount={matchCount} />

      <main className="mt-6 flex-1">{children}</main>

      <footer className="mt-10 hidden items-center justify-between gap-4 border-t border-line pt-4 text-xs text-muted sm:flex">
        <span>Desejo Aberto · só para maiores de 18 anos</span>
        <span className="flex gap-4">
          <a className="hover:text-cream" href="/legal/privacidade">
            Privacidade
          </a>
          <a className="hover:text-cream" href="/legal/termos">
            Termos
          </a>
        </span>
      </footer>
    </div>
  );
}
