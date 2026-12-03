'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Alert, Button, Field, Input, Panel, SectionTitle } from '@/components/ui';
import { apiFetch, errorMessage } from '@/lib/api-client';

export function RedefinirForm({ token }: { token: string }) {
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (pin !== confirm) {
      setError('Os PINs não conferem.');
      return;
    }
    setLoading(true);
    try {
      await apiFetch('/api/auth/reset-pin', {
        method: 'POST',
        body: { token, pin },
        redirectOnAuthError: false,
      });
      setDone(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  if (!token) {
    return (
      <Panel className="space-y-4 p-6">
        <SectionTitle eyebrow="Link inválido" title="Pedir um novo link" />
        <p className="text-sm text-muted">
          Este link não veio completo. Peça um novo e-mail de redefinição.
        </p>
        <Link
          href="/recuperar"
          className="inline-flex h-11 w-full items-center justify-center rounded-full border border-line bg-surface-2 px-5 text-sm font-semibold text-cream"
        >
          Pedir novo link
        </Link>
      </Panel>
    );
  }

  return (
    <Panel className="space-y-6 p-6">
      <SectionTitle
        eyebrow="Quase lá"
        title="Criar novo PIN"
        description="Escolha um PIN de 6 dígitos que você não use em outro lugar. Todas as sessões antigas serão encerradas."
      />

      {done ? (
        <div className="space-y-4">
          <Alert tone="success">PIN alterado. Agora entre com o novo PIN.</Alert>
          <Link
            href="/entrar"
            className="inline-flex h-11 w-full items-center justify-center rounded-full bg-rose px-5 text-sm font-semibold text-white"
          >
            Ir para entrar
          </Link>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={onSubmit}>
          <Field label="Novo PIN">
            <Input
              type="password"
              inputMode="numeric"
              maxLength={6}
              required
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="••••••"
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
              placeholder="••••••"
            />
          </Field>

          {error ? <Alert tone="danger">{error}</Alert> : null}

          <Button type="submit" size="lg" className="w-full" loading={loading}>
            Salvar novo PIN
          </Button>
        </form>
      )}
    </Panel>
  );
}
