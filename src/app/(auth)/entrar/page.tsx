'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert, Button, Field, Input, Panel, SectionTitle } from '@/components/ui';
import { apiFetch, errorMessage } from '@/lib/api-client';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await apiFetch('/api/auth/login', {
        method: 'POST',
        body: { email, pin },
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

  return (
    <Panel className="space-y-6 p-6">
      <SectionTitle
        eyebrow="Bem-vindo de volta"
        title="Entrar"
        description="E-mail e PIN. Nada de nome, foto ou perfil público."
      />

      <form className="space-y-4" onSubmit={onSubmit}>
        <Field label="E-mail">
          <Input
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="voce@exemplo.com"
          />
        </Field>

        <Field label="PIN de 6 dígitos">
          <Input
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            maxLength={6}
            required
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="••••••"
          />
        </Field>

        {error ? <Alert tone="danger">{error}</Alert> : null}

        <Button type="submit" size="lg" className="w-full" loading={loading}>
          Entrar
        </Button>
      </form>

      <div className="flex flex-col gap-2 text-center text-sm text-muted">
        <Link className="hover:text-cream" href="/recuperar">
          Esqueci meu PIN
        </Link>
        <span>
          Não tem conta?{' '}
          <Link className="text-cream underline decoration-rose/60 underline-offset-4" href="/registrar">
            Criar agora
          </Link>
        </span>
      </div>
    </Panel>
  );
}
