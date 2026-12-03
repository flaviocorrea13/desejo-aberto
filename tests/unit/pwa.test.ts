import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const sw = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');
const offlinePage = readFileSync(
  new URL('../../src/app/offline/page.tsx', import.meta.url),
  'utf8',
);

describe('PWA e dados locais', () => {
  it('pré-cacheia apenas assets e a tela offline', () => {
    expect(sw).toContain("const OFFLINE_URL = '/offline'");
    expect(sw).toContain("'/icons/icon-192.png'");
    expect(sw).toContain('STATIC_CACHE');
  });

  it('nunca cacheia API nem HTML autenticado', () => {
    expect(sw).toContain("url.pathname.startsWith('/api/')");
    expect(sw).not.toContain('indexedDB');
    // Navegação só usa a tela offline no fallback, não guarda a página.
    expect(sw).toContain('caches.match(OFFLINE_URL)');
    expect(sw).not.toContain('cache.put(request, response)');
  });

  it('tem tela offline genérica, sem conteúdo do casal', () => {
    expect(offlinePage).toContain('Você está offline');
    expect(offlinePage).toContain('Nada sensível fica');
  });
});
