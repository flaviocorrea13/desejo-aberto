'use client';

import { useCallback, useEffect, useState } from 'react';
import type { AgreementInput, AgreementView } from '@/lib/api-types';
import { apiFetch, errorMessage } from '@/lib/api-client';
import { Alert, Badge, Button, Field, Panel, Textarea } from '@/components/ui';

const EMPTY_FORM: AgreementInput = {
  limits: '',
  rules: '',
  protectionHealth: '',
  safeword: '',
  safewordGesture: '',
  aftercare: '',
};

const STATUS_LABEL: Record<AgreementView['status'], string> = {
  DRAFT: 'rascunho',
  CONFIRMED: 'confirmado',
  PAUSED: 'pausado',
  ENDED: 'encerrado',
};

const statusTone = {
  DRAFT: 'gold',
  CONFIRMED: 'green',
  PAUSED: 'gold',
  ENDED: 'neutral',
} as const;

export function AgreementPanel({
  cardId,
  title = 'Construtor de acordo',
}: {
  cardId: string | null;
  title?: string;
}) {
  const query = cardId ? `?cardId=${encodeURIComponent(cardId)}` : '';
  const [agreement, setAgreement] = useState<AgreementView | null>(null);
  const [form, setForm] = useState<AgreementInput>(EMPTY_FORM);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const apply = useCallback((next: AgreementView | null) => {
    setAgreement(next);
    setForm(
      next
        ? {
            limits: next.limits,
            rules: next.rules,
            protectionHealth: next.protectionHealth,
            safeword: next.safeword,
            safewordGesture: next.safewordGesture,
            aftercare: next.aftercare,
          }
        : EMPTY_FORM,
    );
  }, []);

  useEffect(() => {
    apiFetch<{ agreement: AgreementView | null }>(`/api/agreements${query}`)
      .then((result) => apply(result.agreement))
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoaded(true));
  }, [apply, query]);

  function setField<K extends keyof AgreementInput>(key: K, value: AgreementInput[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function save() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await apiFetch<{ agreement: AgreementView }>(`/api/agreements${query}`, {
        method: 'PUT',
        body: form,
      });
      apply(result.agreement);
      setNotice(
        result.agreement.myConfirmed || result.agreement.partnerConfirmed
          ? 'Acordo salvo. Como o texto mudou, as confirmações foram reiniciadas.'
          : 'Acordo salvo como rascunho. Cada pessoa precisa confirmar o texto atual.',
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!agreement) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await apiFetch<{ agreement: AgreementView }>(
        `/api/agreements/${agreement.id}/confirm`,
        { method: 'POST' },
      );
      apply(result.agreement);
      setNotice(
        result.agreement.status === 'CONFIRMED'
          ? 'Acordo confirmado pelos dois.'
          : 'Sua confirmação foi registrada. Falta a outra pessoa.',
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(action: 'pause' | 'resume' | 'end') {
    if (!agreement) return;
    if (action === 'end' && !window.confirm('Encerrar este acordo? Ele não pode ser reaberto.')) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await apiFetch<{ agreement: AgreementView }>(
        `/api/agreements/${agreement.id}/status`,
        { method: 'POST', body: { action } },
      );
      apply(result.agreement);
      setNotice(
        action === 'pause'
          ? 'Acordo pausado.'
          : action === 'resume'
            ? 'Acordo retomado.'
            : 'Acordo encerrado.',
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (!loaded) {
    return (
      <Panel>
        <p className="text-sm text-muted">Carregando acordo…</p>
      </Panel>
    );
  }

  const locked = agreement?.status === 'ENDED';

  return (
    <Panel className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-xl text-cream">{title}</h2>
        {agreement ? (
          <div className="flex items-center gap-2">
            <Badge tone={statusTone[agreement.status]}>{STATUS_LABEL[agreement.status]}</Badge>
            <Badge tone={agreement.myConfirmed ? 'green' : 'neutral'}>
              você {agreement.myConfirmed ? 'confirmou' : 'não confirmou'}
            </Badge>
          </div>
        ) : (
          <Badge tone="neutral">ainda não existe</Badge>
        )}
      </div>

      <p className="text-sm leading-relaxed text-muted">
        Combinem limites, regras, proteção e saúde, sinal de parada e o cuidado do depois. O texto
        fica cifrado no servidor. Cada pessoa confirma a versão atual; qualquer um pode pausar ou
        encerrar sem justificar.
      </p>

      <div className="grid gap-4">
        <Field
          label="Limites"
          hint="O que não entra no jogo, mesmo com tesão. Sem precisar justificar."
        >
          <Textarea
            value={form.limits}
            onChange={(e) => setField('limits', e.target.value)}
            placeholder="Ex.: sem fotos, sem terceiros em casa, nada que envolva trabalho…"
            disabled={locked}
          />
        </Field>

        <Field label="Regras" hint="Horários, locais, quem fala com quem, o que pode ser dito.">
          <Textarea
            value={form.rules}
            onChange={(e) => setField('rules', e.target.value)}
            placeholder="Ex.: sempre avisar antes, nada depois das 23h, mensagens só no app…"
            disabled={locked}
          />
        </Field>

        <Field
          label="Proteção e saúde"
          hint="Preservativos, testes, o que cada um precisa saber antes de qualquer encontro real."
        >
          <Textarea
            value={form.protectionHealth}
            onChange={(e) => setField('protectionHealth', e.target.value)}
            placeholder="Ex.: preservativo sempre, testes a cada 6 meses, avisar qualquer mudança…"
            disabled={locked}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Palavra de parada" hint="Encerra qualquer cena na hora.">
            <Textarea
              className="min-h-16"
              value={form.safeword}
              onChange={(e) => setField('safeword', e.target.value)}
              placeholder="Ex.: girassol"
              disabled={locked}
            />
          </Field>
          <Field label="Gesto de parada" hint="Para quando não dá para falar." optional>
            <Textarea
              className="min-h-16"
              value={form.safewordGesture}
              onChange={(e) => setField('safewordGesture', e.target.value)}
              placeholder="Ex.: mão aberta duas vezes"
              disabled={locked}
            />
          </Field>
        </div>

        <Field
          label="Depois e cuidado"
          hint="O que cada um precisa nos 30 minutos seguintes e no dia seguinte."
        >
          <Textarea
            value={form.aftercare}
            onChange={(e) => setField('aftercare', e.target.value)}
            placeholder="Ex.: banho junto, água, conversa baixa, mensagem no dia seguinte…"
            disabled={locked}
          />
        </Field>
      </div>

      {error ? <Alert tone="danger">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
        <Button onClick={save} loading={busy} disabled={locked}>
          {agreement ? 'Salvar alterações' : 'Criar acordo'}
        </Button>

        {agreement && (agreement.status === 'DRAFT' || agreement.status === 'CONFIRMED') ? (
          <Button
            variant="secondary"
            onClick={confirm}
            loading={busy}
            disabled={agreement.myConfirmed}
          >
            {agreement.myConfirmed ? 'Aguardando o par' : 'Confirmar por mim'}
          </Button>
        ) : null}

        {agreement?.status === 'DRAFT' || agreement?.status === 'CONFIRMED' ? (
          <Button variant="ghost" size="sm" onClick={() => changeStatus('pause')} disabled={busy}>
            Pausar
          </Button>
        ) : null}
        {agreement?.status === 'PAUSED' ? (
          <Button variant="secondary" size="sm" onClick={() => changeStatus('resume')} disabled={busy}>
            Retomar
          </Button>
        ) : null}
        {agreement && agreement.status !== 'ENDED' ? (
          <Button variant="danger" size="sm" onClick={() => changeStatus('end')} disabled={busy}>
            Encerrar
          </Button>
        ) : null}
      </div>

      {agreement ? (
        <div className="rounded-xl border border-line bg-ink/40 p-4">
          <p className="text-sm font-medium text-cream">
            {agreement.status === 'CONFIRMED'
              ? 'Confirmado pelos dois'
              : 'Confirmação necessária dos dois'}
          </p>
          <p className="mt-1 text-xs text-muted">
            Você: {agreement.myConfirmed ? 'confirmou' : 'ainda não'} · Par:{' '}
            {agreement.partnerConfirmed ? 'confirmou' : 'ainda não'}
          </p>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            Se qualquer pessoa editar o texto, o acordo volta para rascunho e as duas confirmações
            precisam ser refeitas.
          </p>
        </div>
      ) : null}
    </Panel>
  );
}
