import Link from 'next/link';
import type { ReactNode } from 'react';
import { Brand } from '@/components/Brand';

export default function LegalLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-5 py-6 sm:px-8">
      <header className="flex items-center justify-between">
        <Brand />
        <Link href="/" className="text-sm text-muted hover:text-cream">
          Voltar
        </Link>
      </header>
      <main className="prose-invert mt-10 space-y-4 pb-16 text-sm leading-relaxed text-muted [&_h1]:font-display [&_h1]:text-3xl [&_h1]:text-cream [&_h2]:mt-8 [&_h2]:font-display [&_h2]:text-xl [&_h2]:text-cream [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-cream [&_a]:text-rose-soft [&_a]:underline">
        {children}
      </main>
    </div>
  );
}
