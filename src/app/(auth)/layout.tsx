import type { ReactNode } from 'react';
import { Brand } from '@/components/Brand';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <Brand />
      <main className="mt-8">{children}</main>
      <p className="mt-8 text-balance text-xs leading-relaxed text-muted">
        Este app é só para maiores de 18 anos. Suas respostas individuais nunca são mostradas ao
        seu par.
      </p>
      <p className="mt-3 flex gap-4 text-xs text-muted">
        <a className="hover:text-cream" href="/legal/privacidade">
          Privacidade
        </a>
        <a className="hover:text-cream" href="/legal/termos">
          Termos
        </a>
      </p>
    </div>
  );
}
