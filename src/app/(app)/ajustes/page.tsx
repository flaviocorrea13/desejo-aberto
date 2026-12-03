'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { Me } from '@/lib/api-types';
import { apiFetch, errorMessage } from '@/lib/api-client';
import { PushToggle } from '@/components/PushToggle';
import { Alert, Badge, Button, Field, Input, Panel, SectionTitle } from '@/components/ui';

export default function AjustesPage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<Me>('/api/auth/me')
      .then(setMe)
      .catch((err) => setError(errorMessage(err)));
  }, []);

  const couple = me?.couple ?? null;

  return (
    <div className="space-y-5">
      <SectionTitle
        eyebrow="Ajustes"
        title="Sua conta e seus limites"
        description="Tudo aqui é seu. Nada é compartilhado sem os dois estarem de acordo."
      />

      {error ? <Alert tone="danger">{error}</Alert> : null}

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg text-cream">Conta</h2>
          <Badge tone="neutral">18+ confirmado</Badge>
        </div>
        <p className="text-sm text-muted">
          E-mail: <span className="text-cream">{me?.email ?? '…'}</span>
        </p>
        <p className="text-xs leading-relaxed text-muted">
          Não coletamos nome real, foto, localização ou contatos. O e-mail serve para entrar e
          recuperar o PIN.
        </p>
      </Panel>

      <ChangePinPanel />
      <CouplePanel couple={couple} onChange={setMe} />
      <Panel className="space-y-3">
        <h2 className="font-display text-lg text-cream">Notificações</h2>
        <PushToggle />
      </Panel>

      <Panel className="space-y-3">
        <h2 className="font-display text-lg text-cream">Privacidade</h2>
        <p className="text-sm leading-relaxed text-muted">
          Respostas são cifradas no banco e nunca aparecem em logs, notificações ou na tela do par.
          O cálculo de match acontece só no servidor.
        </p>
        <div className="flex flex-wrap gap-4 text-sm">
          <Link className="text-rose-soft underline underline-offset-4" href="/legal/privacidade">
            Política de privacidade
          </Link>
          <Link className="text-rose-soft underline underline-offset-4" href="/legal/termos">
            Termos de uso
          </Link>
        </div>
      </Panel>

      <DeleteAccountPanel />
      <LogoutPanel router={router} />
    </div>
  );
}

function ChangePinPanel() {
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setDone(false);
    if (newPin !== confirm) {
      setError('Os PINs novos não conferem.');
      return;
    }
    setBusy(true);
    try {
      await apiFetch('/api/auth/change-pin', {
        method: 'POST',
        body: { currentPin, newPin },
      });
      setDone(true);
      setCurrentPin('');
      setNewPin('');
      setConfirm('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="space-y-4">
      <h2 className="font-display text-lg text-cream">Trocar PIN</h2>
      <p className="text-sm text-muted">
        As outras sessões abertas são encerradas quando você troca o PIN.
      </p>
      <form className="grid gap-4 sm:grid-cols-3" onSubmit={submit}>
        <Field label="PIN atual">
          <Input
            type="password"
            inputMode="numeric"
            maxLength={6}
            required
            value={currentPin}
            onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
          />
        </Field>
        <Field label="Novo PIN">
          <Input
            type="password"
            inputMode="numeric"
            maxLength={6}
            required
            value={newPin}
            onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
          />
        </Field>
        <Field label="Repetir novo PIN">
          <Input
            type="password"
            inputMode="numeric"
            maxLength={6}
            required
            value={confirm}
            onChange={(e) => setConfirm(e.target.value.replace(/\D/g, '').slice(0, 6))}
          />
        </Field>
        <div className="sm:col-span-3">
          {error ? <Alert tone="danger" className="mb-3">{error}</Alert> : null}
          {done ? <Alert tone="success" className="mb-3">PIN atualizado.</Alert> : null}
          <Button type="submit" loading={busy}>
            Salvar novo PIN
          </Button>
        </div>
      </form>
    </Panel>
  );
}

function CouplePanel({
  couple,
  onChange,
}: {
  couple: Me['couple'];
  onChange: (me: Me) => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function action(next: 'pause' | 'resume' | 'end') {
    if (next === 'end' && !window.confirm('Encerrar o espaço do casal? Todos os matches somem.')) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/couple/status', { method: 'POST', body: { action: next } });
      const me = await apiFetch<Me>('/api/auth/me');
      onChange(me);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (!couple) {
    return (
      <Panel className="space-y-3">
        <h2 className="font-display text-lg text-cream">Espaço do casal</h2>
        <p className="text-sm text-muted">Você ainda não criou nem entrou em um espaço.</p>
      </Panel>
    );
  }

  return (
    <Panel className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg text-cream">Espaço do casal</h2>
        <Badge
          tone={
            couple.status === 'ACTIVE'
              ? 'green'
              : couple.status === 'PENDING'
                ? 'rose'
                : couple.status === 'PAUSED'
                  ? 'gold'
                  : 'neutral'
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
      </div>
      <p className="text-sm text-muted">
        {couple.memberCount} de 2 pessoas. Pausar ou encerrar não exige justificativa.
      </p>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="flex flex-wrap gap-2">
        {couple.status === 'ACTIVE' ? (
          <Button variant="secondary" size="sm" onClick={() => action('pause')} disabled={busy}>
            Pausar espaço
          </Button>
        ) : null}
        {couple.status === 'PAUSED' ? (
          <Button variant="secondary" size="sm" onClick={() => action('resume')} disabled={busy}>
            Retomar espaço
          </Button>
        ) : null}
        {couple.status !== 'ENDED' ? (
          <Button variant="danger" size="sm" onClick={() => action('end')} disabled={busy}>
            Encerrar espaço
          </Button>
        ) : null}
      </div>
    </Panel>
  );
}

function DeleteAccountPanel() {
  const router = useRouter();
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/account', { method: 'DELETE', body: { confirm } });
      router.push('/');
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="space-y-3 border-rose/30">
      <h2 className="font-display text-lg text-cream">Apagar tudo</h2>
      <p className="text-sm leading-relaxed text-muted">
        Remove conta, sessões, respostas, matches e acordos. Se o espaço tem outra pessoa, o espaço
        inteiro é encerrado e os dados compartilhados são apagados. Não há como desfazer.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex-1">
          <Field label="Digite APAGAR para confirmar">
            <Input
              value={confirm}
              onChange={(e) => setConfirm(e.target.value.toUpperCase())}
              placeholder="APAGAR"
              autoComplete="off"
            />
          </Field>
        </div>
        <Button variant="danger" onClick={remove} disabled={confirm !== 'APAGAR'} loading={busy}>
          Apagar conta e dados
        </Button>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </Panel>
  );
}

function LogoutPanel({ router }: { router: ReturnType<typeof useRouter> }) {
  const [busy, setBusy] = useState(false);
  return (
    <Panel className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="font-display text-lg text-cream">Sair</h2>
        <p className="text-sm text-muted">Encerra esta sessão neste dispositivo.</p>
      </div>
      <Button
        variant="ghost"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          await apiFetch('/api/auth/logout', { method: 'POST', redirectOnAuthError: false }).catch(
            () => undefined,
          );
          router.push('/entrar');
          router.refresh();
        }}
      >
        Sair da conta
      </Button>
    </Panel>
  );
}
