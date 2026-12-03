import Link from 'next/link';

export const metadata = {
  title: 'Sem conexão',
  robots: { index: false, follow: false },
};

export default function OfflinePage() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-12">
      <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-rose">
        Desejo Aberto
      </p>
      <h1 className="mt-3 font-display text-3xl text-cream">Você está offline</h1>
      <p className="mt-3 text-sm leading-relaxed text-muted">
        O app precisa de conexão para carregar cartas, matches e acordos. Nada sensível fica
        guardado no seu aparelho.
      </p>
      <Link
        href="/painel"
        className="mt-8 inline-flex h-11 items-center justify-center rounded-full bg-rose px-6 text-sm font-semibold text-white"
      >
        Tentar de novo
      </Link>
      <p className="mt-6 text-xs leading-relaxed text-muted">
        Suas respostas continuam no servidor. Esta tela é genérica e não mostra conteúdo do casal.
      </p>
    </div>
  );
}
