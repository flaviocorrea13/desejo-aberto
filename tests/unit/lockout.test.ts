import { describe, expect, it } from 'vitest';
import { lockDurationForAttempts } from '@/server/auth';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

describe('backoff progressivo do PIN', () => {
  it('não bloqueia nas duas primeiras falhas', () => {
    expect(lockDurationForAttempts(1)).toBeNull();
    expect(lockDurationForAttempts(2)).toBeNull();
  });

  it('escala 1 min -> 5 min -> 15 min -> 1 h', () => {
    expect(lockDurationForAttempts(3)).toBe(1 * MINUTE);
    expect(lockDurationForAttempts(4)).toBe(5 * MINUTE);
    expect(lockDurationForAttempts(5)).toBe(15 * MINUTE);
    expect(lockDurationForAttempts(6)).toBe(1 * HOUR);
    expect(lockDurationForAttempts(20)).toBe(1 * HOUR);
  });
});
