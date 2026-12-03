import Link from 'next/link';
import { cookies } from 'next/headers';
import { Brand } from '@/components/Brand';
import { resolveSession } from '@/server/auth';
import { SESSION_COOKIE } from '@/server/http';

export default async function LandingPage() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value ?? null;
  const session = await resolveSession(token);
  const logged = Boolean(session);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-5 py-6 sm:px-8">
      <header className="flex items-center justify-between gap-4">
        <Brand />
        <nav className="flex items-center gap-3 text-sm">
          {logged ? (
            <Link
              href="/painel"
              className="rounded-full bg-rose px-4 py-2 font-semibold text-white hover:bg-rose-soft"
            >
              Continuar
            </Link>
          ) : (
            <>
              <Link className="text-muted hover:text-cream" href="/entrar">
                Entrar
              </Link>
              <Link
                href="/registrar"
                className="rounded-full bg-rose px-4 py-2 font-semibold text-white hover:bg-rose-soft"
              >
                Criar conta
              </Link>
            </>
          )}
        </nav>
      </header>

      <main className="flex flex-1 flex-col justify-center gap-14 py-16">
        <section className="max-w-3xl space-y-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-rose">
            para casais adultos · 18+
          </p>
          <h1 className="font-display text-4xl leading-[1.05] text-balance text-cream sm:text-6xl">
            Descubram o desejo que vocês têm <span className="text-rose-soft">em comum</span>.
            Só isso.
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-muted sm:text-lg">
            Cada pessoa responde 60 cartas no próprio celular, sem ver as respostas do par. O app
            revela apenas o que combina — e nunca o que ficou escondido.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Link
              href={logged ? '/painel' : '/registrar'}
              className="inline-flex h-12 items-center justify-center rounded-full bg-rose px-7 font-semibold text-white shadow-[0_16px_40px_-16px_rgba(224,68,107,0.9)] hover:bg-rose-soft"
            >
              {logged ? 'Ir para o painel' : 'Criar nosso espaço'}
            </Link>
            <Link
              href={logged ? '/cartas' : '/entrar'}
              className="inline-flex h-12 items-center justify-center rounded-full border border-line bg-surface-2 px-7 font-semibold text-cream hover:border-rose/50"
            >
              {logged ? 'Responder cartas' : 'Já tenho conta'}
            </Link>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-3">
          {[
            {
              title: 'Match só da interseção',
              body: 'O servidor compara as duas respostas e devolve apenas o que os dois querem ou topariam. Passo nunca aparece.',
            },
            {
              title: 'Privacidade por padrão',
              body: 'Respostas cifradas no banco, cálculo só no servidor. Nenhuma tela, log ou notificação mostra o que você marcou.',
            },
            {
              title: 'Consentimento explícito',
              body: 'Limites, palavra de parada e cuidado no depois têm espaço próprio. Subir de nível exige os dois.',
            },
          ].map((item) => (
            <article key={item.title} className="rounded-2xl border border-line bg-surface/70 p-5">
              <h2 className="font-display text-lg text-cream">{item.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">{item.body}</p>
            </article>
          ))}
        </section>

        <section className="rounded-3xl border border-line bg-surface/60 p-6 sm:p-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-xl space-y-2">
              <h2 className="font-display text-2xl text-cream">O que fica escondido, fica escondido.</h2>
              <p className="text-sm leading-relaxed text-muted">
                Exibicionismo, voyeurismo, trocas de poder, hotwife, cuckold, roleplay. O app é uma
                ferramenta de conversa e consentimento — não um feed de conteúdo adulto.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2 text-xs text-muted">
              {['Exibicionismo', 'Voyeurismo', 'Hotwife', 'Cuckold', 'Roleplay', 'Acordos'].map(
                (tag) => (
                  <span key={tag} className="rounded-full border border-line px-3 py-1">
                    {tag}
                  </span>
                ),
              )}
            </div>
          </div>
        </section>

        <p className="rounded-2xl border border-gold/30 bg-gold/5 p-4 text-xs leading-relaxed text-gold">
          Conteúdo para maiores de 18 anos. Terceiros não estão no app: qualquer encontro com outra
          pessoa é combinado e consentido fora dele. Nada aqui incentiva conduta ilegal ou atos em
          local público.
        </p>
      </main>

      <footer className="flex flex-col gap-3 border-t border-line pt-5 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
        <span>Desejo Aberto · feito para dois</span>
        <span className="flex gap-4">
          <Link className="hover:text-cream" href="/legal/privacidade">
            Política de privacidade
          </Link>
          <Link className="hover:text-cream" href="/legal/termos">
            Termos de uso
          </Link>
        </span>
      </footer>
    </div>
  );
}
