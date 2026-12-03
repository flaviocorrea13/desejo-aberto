'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert, Button, Field, Input, Panel, SectionTitle } from '@/components/ui';
import { apiFetch, errorMessage } from '@/lib/api-client';

export default function RegisterPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [age, setAge] = useState(false);
  const [terms, setTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (pin !== confirm) {
      setError('Os PINs não conferem.');
      return;
    }
    if (!age) {
      setError('É necessário confirmar que você tem 18 anos ou mais.');
      return;
    }
    if (!terms) {
      setError('É necessário aceitar os termos de uso e a política de privacidade.');
      return;
    }

    setLoading(true);
    try {
      await apiFetch('/api/auth/register', {
        method: 'POST',
        body: { email, pin, ageConfirmed: true, termsAccepted: true },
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
        eyebrow="Começar"
        title="Criar sua conta"
        description="Sem nome real, sem foto. Só um e-mail e um PIN de 6 dígitos para abrir o app."
      />

      <form className="space-y-4" onSubmit={onSubmit}>
        <Field label="E-mail" hint="Usado só para entrar e recuperar o PIN.">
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

        <Field
          label="PIN de 6 dígitos"
          hint="Evite sequências e números repetidos. Você vai digitar este PIN sempre que abrir o app."
        >
          <Input
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            maxLength={6}
            required
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="••••••"
          />
        </Field>

        <Field label="Repetir PIN">
          <Input
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            maxLength={6}
            required
            value={confirm}
            onChange={(e) => setConfirm(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="••••••"
          />
        </Field>

        <label className="flex items-start gap-3 rounded-xl border border-line bg-ink/40 p-3 text-sm text-muted">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-[var(--color-rose)]"
            checked={age}
            onChange={(e) => setAge(e.target.checked)}
          />
          <span>
            Confirmo que tenho <strong className="text-cream">18 anos ou mais</strong> e que uso
            este app por vontade própria, com consentimento de quem participa.
          </span>
        </label>

        <label className="flex items-start gap-3 rounded-xl border border-line bg-ink/40 p-3 text-sm text-muted">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-[var(--color-rose)]"
            checked={terms}
            onChange={(e) => setTerms(e.target.checked)}
          />
          <span>
            Li e aceito os{' '}
            <a className="text-cream underline underline-offset-4" href="/legal/termos">
              termos de uso
            </a>{' '}
            e a{' '}
            <a className="text-cream underline underline-offset-4" href="/legal/privacidade">
              política de privacidade
            </a>
            , inclusive sobre o tratamento de dados sensíveis.
          </span>
        </label>

        {error ? <Alert tone="danger">{error}</Alert> : null}

        <Button type="submit" size="lg" className="w-full" loading={loading}>
          Criar conta
        </Button>
      </form>

      <p className="text-center text-sm text-muted">
        Já tem conta?{' '}
        <Link className="text-cream underline decoration-rose/60 underline-offset-4" href="/entrar">
          Entrar
        </Link>
      </p>
    </Panel>
  );
}
