'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { MatchSummary } from '@/lib/api-types';
import { apiFetch, errorMessage } from '@/lib/api-client';
import { Alert, Badge, Panel, SectionTitle } from '@/components/ui';

export default function MatchesPage() {
  const [items, setItems] = useState<MatchSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ items: MatchSummary[] }>('/api/matches')
      .then((result) => setItems(result.items))
      .catch((err) => setError(errorMessage(err)));
  }, []);

  return (
    <div className="space-y-4">
      <SectionTitle
        eyebrow="Compatibilidades"
        title="Matches"
        description="Só aparece aqui o que os dois querem ou topariam, com papéis e níveis de realidade compatíveis."
      />

      {error ? <Alert tone="danger">{error}</Alert> : null}

      {!items ? (
        <Panel>
          <p className="text-sm text-muted">Carregando matches…</p>
        </Panel>
      ) : items.length === 0 ? (
        <Panel className="space-y-3">
          <Badge tone="neutral">nada por aqui ainda</Badge>
          <h2 className="font-display text-xl text-cream">Categoria ainda não liberada</h2>
          <p className="max-w-xl text-sm leading-relaxed text-muted">
            Matches aparecem quando <strong className="text-cream">os dois</strong> concluem
            todas as cartas de uma categoria. Não mostramos quantas cartas o par respondeu nem o
            que ficou de fora — esse é o combinado. Se você já terminou uma categoria, veja no
            painel se está “aguardando seu par”.
          </p>
          <Link href="/cartas" className="text-sm text-rose-soft underline underline-offset-4">
            Continuar respondendo
          </Link>
        </Panel>
      ) : (
        <ul className="space-y-3">
          {items.map((match) => (
            <li key={match.cardId}>
              <Link href={`/matches/${match.cardId}`} className="block">
                <Panel className="flex items-center justify-between gap-4 transition-colors hover:border-rose/40">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="rose">{match.category}</Badge>
                      <span className="text-xs text-muted">
                        {new Date(match.matchedAt).toLocaleDateString('pt-BR')}
                      </span>
                    </div>
                    <p className="font-display text-lg text-cream">{match.title}</p>
                  </div>
                  <span aria-hidden className="text-muted">
                    →
                  </span>
                </Panel>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
