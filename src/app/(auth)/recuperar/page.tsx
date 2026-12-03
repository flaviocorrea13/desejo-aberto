'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Alert, Button, Field, Input, Panel, SectionTitle } from '@/components/ui';
import { apiFetch, errorMessage } from '@/lib/api-client';

export default function RecuperarPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await apiFetch('/api/auth/magic-link', {
        method: 'POST',
        body: { email },
        redirectOnAuthError: false,
      });
      setSent(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Panel className="space-y-6 p-6">
      <SectionTitle
        eyebrow="Recuperar acesso"
        title="Redefinir PIN"
        description="Enviamos um link de uso único, válido por 20 minutos. O e-mail não revela nada sobre suas respostas."
      />

      {sent ? (
        <Alert tone="success">
          Se existir uma conta com este e-mail, o link de redefinição está a caminho. Confira também
          o spam.
        </Alert>
      ) : (
        <form className="space-y-4" onSubmit={onSubmit}>
          <Field label="E-mail da conta">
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

          {error ? <Alert tone="danger">{error}</Alert> : null}

          <Button type="submit" size="lg" className="w-full" loading={loading}>
            Enviar link
          </Button>
        </form>
      )}

      <p className="text-center text-sm text-muted">
        <Link className="hover:text-cream" href="/entrar">
          Voltar para entrar
        </Link>
      </p>
    </Panel>
  );
}
