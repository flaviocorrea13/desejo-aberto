'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert, Button, Field, Input, Panel, SectionTitle } from '@/components/ui';
import { apiFetch, errorMessage } from '@/lib/api-client';

export default function UnlockPage() {
  const router = useRouter();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await apiFetch('/api/auth/unlock', {
        method: 'POST',
        body: { pin },
        redirectOnAuthError: false,
      });
      router.push('/painel');
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function logout() {
    await apiFetch('/api/auth/logout', { method: 'POST', redirectOnAuthError: false }).catch(
      () => undefined,
    );
    router.push('/entrar');
    router.refresh();
  }

  return (
    <Panel className="space-y-6 p-6">
      <SectionTitle
        eyebrow="App bloqueado"
        title="Digite seu PIN"
        description="Por segurança, o app pede o PIN de novo depois de um tempo fechado."
      />

      <form className="space-y-4" onSubmit={onSubmit}>
        <Field label="PIN de 6 dígitos">
          <Input
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            maxLength={6}
            autoFocus
            required
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="••••••"
          />
        </Field>

        {error ? <Alert tone="danger">{error}</Alert> : null}

        <Button type="submit" size="lg" className="w-full" loading={loading}>
          Desbloquear
        </Button>
      </form>

      <div className="flex flex-col gap-2 text-center text-sm text-muted">
        <Link className="hover:text-cream" href="/recuperar">
          Esqueci meu PIN
        </Link>
        <button type="button" className="hover:text-cream" onClick={logout}>
          Sair desta conta
        </button>
      </div>
    </Panel>
  );
}
