import { beforeEach, describe, expect, it } from 'vitest';
import { loadBest, loadSettings, recordScore, saveSettings } from '../src/ui/settings';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  };
});

describe('settings and best scores', () => {
  it('saves settings and clamps bad stored values', () => {
    expect(loadSettings()).toEqual({ volume: 0.5, mode: 'easy' });
    saveSettings({ volume: 0.2, mode: 'hard' });
    expect(loadSettings()).toEqual({ volume: 0.2, mode: 'hard' });
    store.set('kr.settings', '{"volume":7,"mode":"insane"}');
    expect(loadSettings()).toEqual({ volume: 1, mode: 'easy' });
    store.set('kr.settings', 'not json');
    expect(loadSettings().mode).toBe('easy');
  });

  it('keeps only the best score per day', () => {
    expect(recordScore(1, 40)).toBe(true);
    expect(recordScore(1, 30)).toBe(false);
    expect(recordScore(1, 55)).toBe(true);
    expect(recordScore(2, 10)).toBe(true);
    expect(loadBest()).toEqual({ 1: 55, 2: 10 });
  });

  it('works without storage (blocked): defaults, no crash', () => {
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadSettings().volume).toBe(0.5);
    expect(() => recordScore(1, 5)).not.toThrow();
  });
});
