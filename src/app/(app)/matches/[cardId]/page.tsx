'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { MatchDetailView } from '@/lib/api-types';
import { INTENSITY_LABEL, REALITY_LABEL } from '@/lib/cards';
import { apiFetch, errorMessage } from '@/lib/api-client';
import { AgreementPanel } from '@/components/AgreementPanel';
import { Alert, Badge, Panel, SectionTitle } from '@/components/ui';

export default function MatchDetailPage() {
  const params = useParams<{ cardId: string }>();
  const cardId = params?.cardId;
  const [match, setMatch] = useState<MatchDetailView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!cardId) return;
    apiFetch<MatchDetailView>(`/api/matches/${cardId}`)
      .then(setMatch)
      .catch((err) => setError(errorMessage(err)));
  }, [cardId]);

  if (error) {
    return (
      <div className="space-y-4">
        <Alert tone="danger">{error}</Alert>
        <Link href="/matches" className="text-sm text-rose-soft underline underline-offset-4">
          Voltar para matches
        </Link>
      </div>
    );
  }

  if (!match) {
    return (
      <Panel>
        <p className="text-sm text-muted">Carregando match…</p>
      </Panel>
    );
  }

  return (
    <div className="space-y-4">
      <Link href="/matches" className="text-xs text-muted hover:text-cream">
        ← Matches
      </Link>

      <SectionTitle
        eyebrow={match.card.category}
        title={match.card.title}
        description={match.card.text}
      />

      <div className="flex flex-wrap gap-2">
        <Badge tone="rose">match desde {new Date(match.matchedAt).toLocaleDateString('pt-BR')}</Badge>
        {match.card.roles ? <Badge tone="neutral">carta com papéis</Badge> : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Panel className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Você</p>
          <dl className="space-y-2 text-sm">
            {match.mine.role ? (
              <Row label="Papel" value={match.mine.role} />
            ) : match.card.roles ? (
              <Row label="Papel" value="Tanto faz" />
            ) : null}
            <Row label="Realidade" value={REALITY_LABEL[match.mine.reality]} />
            <Row
              label="Intensidade"
              value={match.mine.intensity ? INTENSITY_LABEL[match.mine.intensity] : '—'}
            />
          </dl>
        </Panel>

        <Panel className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Seu par</p>
          <dl className="space-y-2 text-sm">
            {match.partner.role ? (
              <Row label="Papel" value={match.partner.role} />
            ) : match.card.roles ? (
              <Row label="Papel" value="Tanto faz" />
            ) : null}
            <Row label="Realidade" value={REALITY_LABEL[match.partner.reality]} />
            <Row
              label="Intensidade"
              value={match.partner.intensity ? INTENSITY_LABEL[match.partner.intensity] : '—'}
            />
          </dl>
        </Panel>
      </div>

      <Alert tone="warning">{match.warning}</Alert>

      <AgreementPanel cardId={match.card.id} title="Acordo para esta carta" />
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line/60 pb-2 last:border-0 last:pb-0">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right text-cream">{value}</dd>
    </div>
  );
}
