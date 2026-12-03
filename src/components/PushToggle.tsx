'use client';

import { useEffect, useState } from 'react';
import type { PushKeyView } from '@/lib/api-types';
import { apiFetch, errorMessage } from '@/lib/api-client';
import { Alert, Button } from '@/components/ui';

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const normalized = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(normalized);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export function PushToggle() {
  const [key, setKey] = useState<PushKeyView | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<PushKeyView>('/api/push/key')
      .then(async (result) => {
        setKey(result);
        if (result.enabled && 'serviceWorker' in navigator) {
          const registration = await navigator.serviceWorker.getRegistration();
          const existing = await registration?.pushManager.getSubscription();
          setSubscribed(Boolean(existing));
        }
      })
      .catch((err) => setError(errorMessage(err)));
  }, []);

  async function ensureRegistration() {
    if (!('serviceWorker' in navigator)) throw new Error('Este navegador não suporta push.');
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing) return existing;
    return navigator.serviceWorker.register('/sw.js');
  }

  async function subscribe() {
    if (!key?.publicKey) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setError('Permissão de notificação negada no navegador.');
        return;
      }
      const registration = await ensureRegistration();
      await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: base64ToBytes(key.publicKey),
      });
      await apiFetch('/api/push/subscribe', {
        method: 'POST',
        body: subscription.toJSON(),
      });
      setSubscribed(true);
      setMessage('Notificações discretas ativadas.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function unsubscribe() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await apiFetch('/api/push/unsubscribe', {
          method: 'POST',
          body: { endpoint: subscription.endpoint },
        });
        await subscription.unsubscribe();
      }
      setSubscribed(false);
      setMessage('Notificações desativadas.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm leading-relaxed text-muted">
        O aviso é sempre genérico: &quot;Tem novidade no espaço de vocês&quot;. Nada de título de
        carta, categoria ou resposta na tela bloqueada.
      </p>

      {!key ? (
        <p className="text-sm text-muted">Verificando suporte…</p>
      ) : !key.enabled ? (
        <Alert tone="info">
          Push ainda não configurado neste servidor. Quando as chaves VAPID estiverem definidas, o
          botão aparece aqui.
        </Alert>
      ) : (
        <>
          {subscribed ? (
            <Button variant="secondary" onClick={unsubscribe} loading={busy}>
              Desativar notificações
            </Button>
          ) : (
            <Button onClick={subscribe} loading={busy}>
              Ativar notificações discretas
            </Button>
          )}
          {message ? <Alert tone="success">{message}</Alert> : null}
          {error ? <Alert tone="danger">{error}</Alert> : null}
        </>
      )}
    </div>
  );
}
