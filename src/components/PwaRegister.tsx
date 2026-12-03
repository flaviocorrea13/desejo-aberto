'use client';

import { useEffect } from 'react';

/**
 * Registra o service worker só em produção. O SW NÃO faz cache de páginas
 * autenticadas nem de respostas de API — só recebe push e abre o app.
 */
export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (!('serviceWorker' in navigator)) return;
    const register = () => {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    };
    window.addEventListener('load', register);
    return () => window.removeEventListener('load', register);
  }, []);

  return null;
}
