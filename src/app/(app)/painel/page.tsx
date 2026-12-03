'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { CardsView, MatchSummary, Me, ProgressView } from '@/lib/api-types';
import { apiFetch, errorMessage } from '@/lib/api-client';
import { Alert, Badge, Button, Field, Input, Panel, SectionTitle } from '@/components/ui';

type Overview = {
  me: Me;
  cards: CardsView;
  matches: MatchSummary[];
  progress: ProgressView;
};

export default function PainelPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joinAge, setJoinAge] = useState(false);
  const [invite, setInvite] = useState<{ code: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      const me = await apiFetch<Me>('/api/auth/me');

      if (!me.couple) {
        setData({
          me,
          cards: { total: 0, answeredCount: 0, items: [] },
          matches: [],
          progress: { total: { answered: 0, total: 0 }, categories: [] },
        });
        return;
      }

      const [cards, matches, progress] = await Promise.all([
        apiFetch<CardsView>('/api/cards'),
        apiFetch<{ items: MatchSummary[] }>('/api/matches'),
        apiFetch<ProgressView>('/api/progress'),
      ]);
      setData({ me, cards, matches: matches.items, progress });
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function createCouple() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/couple', { method: 'POST' });
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function joinCouple(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!joinAge) {
      setError('É necessário confirmar que você tem 18 anos ou mais.');
      return;
    }
    setBusy(true);
    try {
      await apiFetch('/api/couple/join', {
        method: 'POST',
        body: { code: joinCode, ageConfirmed: true },
      });
      setJoinCode('');
      setJoinAge(false);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function generateInvite() {
    setBusy(true);
    setError(null);
    try {
      const created = await apiFetch<{ code: string; expiresAt: string }>('/api/couple/invite', {
        method: 'POST',
      });
      setInvite({ code: created.code, expiresAt: created.expiresAt });
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function copyCode() {
    if (!invite) return;
    try {
      await navigator.clipboard.writeText(invite.code.replace(/\s/g, ''));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Não foi possível copiar. Selecione o código manualmente.');
    }
  }

  if (!data) {
    return (
      <Panel className="space-y-3">
        <p className="text-sm text-muted">Carregando seu espaço…</p>
        {error ? <Alert tone="danger">{error}</Alert> : null}
      </Panel>
    );
  }

  const { me, cards, matches } = data;
  const couple = me.couple;
  const progress = cards.total > 0 ? Math.round((cards.answeredCount / cards.total) * 100) : 0;

  return (
    <div className="space-y-5">
      <SectionTitle
        eyebrow="Painel"
        title={couple?.isComplete ? 'O espaço de vocês' : 'Seu espaço privado'}
        description={
          couple?.isComplete
            ? 'Cada um responde no próprio celular. O que não for compatível simplesmente não aparece.'
            : 'Crie o espaço e convide a pessoa com quem você quer jogar. Cada um tem login próprio.'
        }
      />

      {error ? <Alert tone="danger">{error}</Alert> : null}

      {!couple ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Panel className="space-y-4">
            <h2 className="font-display text-xl text-cream">Criar o espaço</h2>
            <p className="text-sm leading-relaxed text-muted">
              Você vira a primeira pessoa do casal e recebe um código de convite válido por 48h.
            </p>
            <Button onClick={createCouple} loading={busy} className="w-full">
              Criar espaço do casal
            </Button>
          </Panel>

          <Panel className="space-y-4">
            <h2 className="font-display text-xl text-cream">Entrar com convite</h2>
            <form className="space-y-3" onSubmit={joinCouple}>
              <Field label="Código de 16 caracteres">
                <Input
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="ABCD EFGH JKLM NPQR"
                  autoComplete="off"
                  spellCheck={false}
                  required
                />
              </Field>
              <label className="flex items-start gap-3 rounded-xl border border-line bg-ink/40 p-3 text-xs text-muted">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 accent-[var(--color-rose)]"
                  checked={joinAge}
                  onChange={(e) => setJoinAge(e.target.checked)}
                />
                <span>Confirmo que tenho 18 anos ou mais e que participo por vontade própria.</span>
              </label>
              <Button type="submit" variant="secondary" className="w-full" loading={busy}>
                Entrar no espaço
              </Button>
            </form>
          </Panel>
        </div>
      ) : couple.status === 'PAUSED' ? (
        <Panel className="space-y-3">
          <Badge tone="gold">pausado</Badge>
          <h2 className="font-display text-xl text-cream">Tudo em pausa</h2>
          <p className="text-sm text-muted">
            Qualquer um dos dois pode pausar. Retomem quando fizer sentido para vocês.
          </p>
          <ResumeCoupleButton onDone={load} onError={setError} />
        </Panel>
      ) : couple.status === 'ENDED' ? (
        <Panel className="space-y-3">
          <Badge tone="neutral">encerrado</Badge>
          <h2 className="font-display text-xl text-cream">Este espaço foi encerrado</h2>
          <p className="text-sm leading-relaxed text-muted">
            Ninguém vê mais cartas, respostas ou matches deste espaço. Se quiser recomeçar do zero,
            apague a conta em Ajustes — isso remove os dados do casal permanentemente.
          </p>
          <Link href="/ajustes" className="text-sm text-rose-soft underline underline-offset-4">
            Ir para Ajustes
          </Link>
        </Panel>
      ) : !couple.isComplete ? (
        <div className="space-y-4">
          <Panel className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-xl text-cream">Convide seu par</h2>
              <Badge tone="rose">1 de 2 pessoas</Badge>
            </div>
            <p className="text-sm leading-relaxed text-muted">
              Gere um código de uso único. Mostre só para a pessoa com quem você quer dividir o
              espaço — ele expira em 48h.
            </p>

            {invite ? (
              <div className="space-y-3 rounded-2xl border border-rose/30 bg-rose/5 p-4">
                <p className="font-mono text-xl tracking-[0.2em] text-cream">{invite.code}</p>
                <p className="text-xs text-muted">
                  Válido até {new Date(invite.expiresAt).toLocaleString('pt-BR')}. Este código não
                  aparece de novo.
                </p>
                <Button size="sm" variant="secondary" onClick={copyCode}>
                  {copied ? 'Copiado' : 'Copiar código'}
                </Button>
              </div>
            ) : couple.invite ? (
              <Alert tone="info">
                Já existe um convite ativo terminando em{' '}
                <strong className="text-cream">{couple.invite.last4}</strong>. Por segurança, o
                código completo não é mostrado de novo. Gere um novo para ver e compartilhar.
              </Alert>
            ) : null}

            <Button onClick={generateInvite} loading={busy}>
              {invite || couple.invite ? 'Gerar novo código' : 'Gerar código de convite'}
            </Button>
          </Panel>

          <Panel className="space-y-3">
            <h2 className="font-display text-lg text-cream">Recebeu um código?</h2>
            <p className="text-sm text-muted">
              Saia desta conta e entre com a sua própria para usar o convite.
            </p>
          </Panel>
        </div>
      ) : (
        <div className="space-y-4">
          <Panel className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-xl text-cream">Progresso das cartas</h2>
              <Badge tone="rose">2 de 2 pessoas</Badge>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full rounded-full bg-rose transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="text-sm text-muted">
              Você respondeu <strong className="text-cream">{cards.answeredCount}</strong> de{' '}
              {cards.total} cartas. Seu par tem o próprio progresso, que não aparece aqui.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Link
                href="/cartas"
                className="inline-flex h-11 flex-1 items-center justify-center rounded-full bg-rose px-5 text-sm font-semibold text-white hover:bg-rose-soft"
              >
                {cards.answeredCount === 0 ? 'Começar pelas cartas' : 'Continuar cartas'}
              </Link>
              <Link
                href="/matches"
                className="inline-flex h-11 flex-1 items-center justify-center rounded-full border border-line bg-surface-2 px-5 text-sm font-semibold text-cream hover:border-rose/50"
              >
                Ver matches ({matches.length})
              </Link>
            </div>
          </Panel>

          <Panel className="space-y-3">
            <h2 className="font-display text-lg text-cream">Progresso por categoria</h2>
            <ul className="space-y-2">
              {data.progress.categories.map((category) => (
                <li
                  key={category.category}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-line/60 pb-2 text-sm last:border-0 last:pb-0"
                >
                  <span className="text-cream">{category.category}</span>
                  <span className="flex items-center gap-2 text-xs text-muted">
                    <span>
                      {category.answered}/{category.total}
                    </span>
                    {category.myCompleted ? (
                      category.peerStatus === 'waiting' ? (
                        <span className="rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-gold">
                          aguardando seu par
                        </span>
                      ) : (
                        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-300">
                          liberada
                        </span>
                      )
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-xs leading-relaxed text-muted">
              O progresso do par nunca é exibido em números. Você só vê &quot;aguardando seu
              par&quot; quando a sua parte da categoria já terminou.
            </p>
          </Panel>

          {matches.length > 0 ? (
            <Panel className="space-y-3">
              <h2 className="font-display text-lg text-cream">Últimos matches</h2>
              <ul className="divide-y divide-line">
                {matches.slice(0, 3).map((match) => (
                  <li key={match.cardId}>
                    <Link
                      href={`/matches/${match.cardId}`}
                      className="flex items-center justify-between gap-3 py-3 text-sm hover:text-rose-soft"
                    >
                      <span>
                        <span className="text-cream">{match.title}</span>
                        <span className="ml-2 text-xs uppercase tracking-wide text-muted">
                          {match.category}
                        </span>
                      </span>
                      <span aria-hidden>→</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
      )}
    </div>
  );
}

function ResumeCoupleButton({
  onDone,
  onError,
}: {
  onDone: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="secondary"
      loading={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await apiFetch('/api/couple/status', { method: 'POST', body: { action: 'resume' } });
          await onDone();
        } catch (err) {
          onError(errorMessage(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      Retomar espaço
    </Button>
  );
}
