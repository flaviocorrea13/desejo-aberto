import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateSeed } from '@/lib/cards';

function loadSeed(): unknown {
  const text = readFileSync(new URL('../../seed/cards.seed.json', import.meta.url), 'utf8');
  return JSON.parse(text.replace(/^\uFEFF/, ''));
}

describe('seed de cartas', () => {
  const raw = loadSeed();
  const { cards, categories } = validateSeed(raw);

  it('tem exatamente 60 cartas', () => {
    expect(cards).toHaveLength(60);
  });

  it('tem ids únicos e no padrão', () => {
    const ids = cards.map((c) => c.id);
    expect(new Set(ids).size).toBe(60);
    for (const id of ids) expect(id).toMatch(/^[a-z]{2}-\d{2}$/);
  });

  it('não repete títulos', () => {
    const titles = cards.map((c) => c.titulo.toLowerCase());
    expect(new Set(titles).size).toBe(titles.length);
  });

  it('cada carta é simétrica (null) ou tem exatamente 2 papéis diferentes', () => {
    for (const card of cards) {
      if (card.papeis === null) continue;
      expect(card.papeis).toHaveLength(2);
      expect(card.papeis[0].toLowerCase()).not.toBe(card.papeis[1].toLowerCase());
    }
  });

  it('mantém a distribuição por categoria', () => {
    const counts = new Map<string, number>();
    for (const card of cards) counts.set(card.cat, (counts.get(card.cat) ?? 0) + 1);

    expect(Object.fromEntries(counts)).toEqual({
      Exibicionismo: 10,
      Voyeurismo: 7,
      Hotwife: 12,
      Cuckold: 8,
      'Troca de lugares': 2,
      Roleplay: 3,
      Lugares: 3,
      'Conversa e ciúme': 5,
      Acordos: 5,
      'Depois e cuidado': 5,
    });
    expect(categories).toHaveLength(10);
  });

  it('tem categorias e textos preenchidos', () => {
    for (const card of cards) {
      expect(card.cat.trim().length).toBeGreaterThan(0);
      expect(card.titulo.trim().length).toBeGreaterThan(0);
      expect(card.texto.trim().length).toBeGreaterThanOrEqual(20);
    }
  });

  it('falha com id duplicado', () => {
    const copy = structuredClone(raw) as Array<Record<string, unknown>>;
    copy[1]!.id = copy[0]!.id;
    expect(() => validateSeed(copy)).toThrow(/id duplicado/);
  });

  it('falha com quantidade diferente de 60', () => {
    const copy = structuredClone(raw) as Array<Record<string, unknown>>;
    copy.pop();
    expect(() => validateSeed(copy)).toThrow(/exatamente 60/);
  });

  it('falha com papéis iguais', () => {
    const copy = structuredClone(raw) as Array<Record<string, unknown>>;
    copy[0]!.papeis = ['Igual', 'Igual'];
    expect(() => validateSeed(copy)).toThrow(/papéis precisam ser diferentes/);
  });

  it('falha com categoria desconhecida', () => {
    const copy = structuredClone(raw) as Array<Record<string, unknown>>;
    copy[0]!.cat = 'Categoria inventada';
    expect(() => validateSeed(copy)).toThrow(/Seed inválido/);
  });

  it('falha com papel triplo', () => {
    const copy = structuredClone(raw) as Array<Record<string, unknown>>;
    copy[0]!.papeis = ['A', 'B', 'C'];
    expect(() => validateSeed(copy)).toThrow(/Seed inválido/);
  });
});
