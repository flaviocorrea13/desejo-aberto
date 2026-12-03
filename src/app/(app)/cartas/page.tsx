'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CardsView, CardView } from '@/lib/api-types';
import {
  DECISION_LABEL,
  INTENSITY_LABEL,
  REALITY_LABEL,
  type Decision,
  type Intensity,
  type Reality,
  type RoleChoice,
} from '@/lib/cards';
import { apiFetch, errorMessage } from '@/lib/api-client';
import { Alert, Badge, Button, Chip, Panel, SectionTitle } from '@/components/ui';

type Draft = {
  decision: Decision | null;
  intensity: Intensity | null;
  role: RoleChoice | null;
  reality: Reality | null;
};

const EMPTY: Draft = { decision: null, intensity: null, role: null, reality: null };

export default function CartasPage() {
  const [data, setData] = useState<CardsView | null>(null);
  const [index, setIndex] = useState(0);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await apiFetch<CardsView>('/api/cards');
      setData(result);
      setIndex((current) => {
        if (current < result.items.length) return current;
        return 0;
      });
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const card: CardView | undefined = data?.items[index];

  useEffect(() => {
    if (!card) return;
    setDraft(
      card.myResponse
        ? {
            decision: card.myResponse.decision,
            intensity: card.myResponse.intensity,
            role: card.myResponse.role,
            reality: card.myResponse.reality,
          }
        : EMPTY,
    );
  }, [card]);

  const canSave = useMemo(() => {
    if (!card) return false;
    if (!draft.decision) return false;
    if (draft.decision === 'PASS') return true;
    if (!draft.reality) return false;
    if (card.roles && !draft.role) return false;
    return true;
  }, [card, draft]);

  async function save() {
    if (!card || !draft.decision) return;
    setSaving(true);
    setError(null);
    setToast(null);

    const body =
      draft.decision === 'PASS'
        ? { decision: 'PASS', reality: 'FANTASY' as const, intensity: null, role: null }
        : {
            decision: draft.decision,
            reality: draft.reality,
            intensity: draft.intensity,
            role: card.roles ? draft.role : null,
          };

    try {
      const result = await apiFetch<{ card: CardView }>(
        `/api/cards/${card.id}/response`,
        { method: 'PUT', body },
      );

      setData((current) => {
        if (!current) return current;
        const items = current.items.map((item) => (item.id === result.card.id ? result.card : item));
        const answeredCount = items.filter((item) => item.myResponse !== null).length;
        return { ...current, items, answeredCount };
      });

      if (draft.decision === 'PASS') {
        setToast('Registrado. Ninguém é avisado de um "passo".');
      } else {
        setToast('Resposta salva. Ela nunca é mostrada ao seu par.');
      }

      advance();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function advance() {
    if (!data) return;
    const nextUnanswered = data.items.findIndex(
      (item, itemIndex) => itemIndex > index && item.myResponse === null,
    );
    if (nextUnanswered > -1) {
      setIndex(nextUnanswered);
      return;
    }
    if (index < data.items.length - 1) {
      setIndex((current) => current + 1);
    }
  }

  if (!data) {
    return (
      <Panel className="space-y-3">
        <p className="text-sm text-muted">Carregando cartas…</p>
        {error ? <Alert tone="danger">{error}</Alert> : null}
      </Panel>
    );
  }

  if (!card) {
    return <Alert tone="info">Nenhuma carta disponível.</Alert>;
  }

  const progress = Math.round((data.answeredCount / data.total) * 100);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SectionTitle
          eyebrow="Catálogo"
          title="Uma carta por vez"
          description="Responda com o que você sente, não com o que acha que o par quer ouvir."
        />
        <Badge tone="neutral">
          {data.answeredCount} de {data.total}
        </Badge>
      </div>

      <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
        <div className="h-full rounded-full bg-rose transition-all" style={{ width: `${progress}%` }} />
      </div>

      <Panel className="space-y-5 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="rose">{card.category}</Badge>
            {card.myResponse ? <Badge tone="green">respondida</Badge> : null}
          </div>
          <span className="text-xs text-muted">
            {index + 1} / {data.items.length}
          </span>
        </div>

        <div className="space-y-2">
          <h2 className="font-display text-2xl leading-tight text-cream">{card.title}</h2>
          <p className="text-base leading-relaxed text-cream/90">{card.text}</p>
        </div>

        {card.roles ? (
          <div className="rounded-xl border border-line bg-ink/40 p-3 text-xs text-muted">
            <span className="uppercase tracking-wide text-cream/70">Papéis desta carta:</span>{' '}
            <strong className="text-cream">{card.roles[0]}</strong> ·{' '}
            <strong className="text-cream">{card.roles[1]}</strong>. Escolham papéis diferentes ou
            &quot;tanto faz&quot; para o match valer.
          </div>
        ) : null}

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Sua decisão</p>
          <div className="grid grid-cols-3 gap-2">
            {(['WANT', 'MAYBE', 'PASS'] as const).map((decision) => (
              <button
                key={decision}
                type="button"
                onClick={() =>
                  setDraft((current) => ({
                    ...current,
                    decision,
                    intensity: decision === 'PASS' ? null : current.intensity,
                    role: decision === 'PASS' ? null : current.role,
                    reality: decision === 'PASS' ? null : current.reality,
                  }))
                }
                className={[
                  'rounded-xl border px-3 py-3 text-sm font-semibold transition-colors',
                  draft.decision === decision
                    ? decision === 'PASS'
                      ? 'border-line bg-surface-2 text-cream'
                      : 'border-rose bg-rose/15 text-cream'
                    : 'border-line bg-ink/40 text-muted hover:border-rose/40 hover:text-cream',
                ].join(' ')}
              >
                {DECISION_LABEL[decision]}
              </button>
            ))}
          </div>
          {draft.decision === 'PASS' ? (
            <p className="text-xs leading-relaxed text-muted">
              Passo nunca aparece para o par e não gera aviso de rejeição.
            </p>
          ) : null}
        </div>

        {draft.decision && draft.decision !== 'PASS' ? (
          <div className="space-y-4 border-t border-line pt-4">
            {card.roles ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Seu papel
                </p>
                <div className="flex flex-wrap gap-2">
                  {(['A', 'B'] as const).map((role) => (
                    <Chip
                      key={role}
                      active={draft.role === role}
                      onClick={() => setDraft((current) => ({ ...current, role }))}
                    >
                      {role === 'A' ? card.roles![0] : card.roles![1]}
                    </Chip>
                  ))}
                  <Chip
                    active={draft.role === 'EITHER'}
                    onClick={() => setDraft((current) => ({ ...current, role: 'EITHER' }))}
                  >
                    Tanto faz
                  </Chip>
                </div>
              </div>
            ) : null}

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                Intensidade <span className="normal-case text-muted/60">(opcional)</span>
              </p>
              <div className="flex flex-wrap gap-2">
                {(['OPEN', 'YES', 'VERY'] as const).map((intensity) => (
                  <Chip
                    key={intensity}
                    active={draft.intensity === intensity}
                    onClick={() =>
                      setDraft((current) => ({
                        ...current,
                        intensity: current.intensity === intensity ? null : intensity,
                      }))
                    }
                  >
                    {INTENSITY_LABEL[intensity]}
                  </Chip>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                Nível de realidade
              </p>
              <div className="flex flex-wrap gap-2">
                {(['FANTASY', 'MAYBE_FUTURE', 'REAL'] as const).map((reality) => (
                  <Chip
                    key={reality}
                    active={draft.reality === reality}
                    onClick={() => setDraft((current) => ({ ...current, reality }))}
                  >
                    {REALITY_LABEL[reality]}
                  </Chip>
                ))}
              </div>
              <p className="text-xs leading-relaxed text-muted">
                Só fantasia combina com só fantasia ou talvez no futuro. Quero de verdade não combina
                com quem só fantasia.
              </p>
            </div>
          </div>
        ) : null}

        {error ? <Alert tone="danger">{error}</Alert> : null}
        {toast ? <Alert tone="success">{toast}</Alert> : null}

        <div className="flex flex-col gap-2 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIndex((current) => Math.max(0, current - 1))}
              disabled={index === 0}
            >
              ← Anterior
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIndex((current) => Math.min(data.items.length - 1, current + 1))}
              disabled={index === data.items.length - 1}
            >
              Próxima →
            </Button>
          </div>
          <div className="flex items-center gap-2">
            {card.myResponse ? (
              <Link href="/matches" className="text-xs text-muted underline underline-offset-4">
                Ver matches
              </Link>
            ) : null}
            <Button onClick={save} disabled={!canSave} loading={saving}>
              {card.myResponse ? 'Atualizar resposta' : 'Salvar resposta'}
            </Button>
          </div>
        </div>
      </Panel>

      <p className="text-xs leading-relaxed text-muted">
        Pode mudar de ideia quando quiser. Se você trocar para <strong>Passo</strong>, um match que
        existia desaparece em silêncio — sem aviso e sem justificativa.
      </p>
    </div>
  );
}
