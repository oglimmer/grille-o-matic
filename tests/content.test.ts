import { describe, expect, it } from 'vitest';
import { loadContent, validateContent } from '../src/sim/content';

describe('content', () => {
  it('data/*.json is valid', () => {
    const c = loadContent();
    expect(c.stations).toHaveLength(21);
    expect(c.robot.miniFridgeSize).toBe(10);
    expect(c.items.find((i) => i.id === 'tray')).toBeUndefined();
  });

  it('catches a broken reference', () => {
    const c = loadContent();
    const broken = { ...c, menu: [{ day: 1, recipes: ['lasagne'] }] };
    expect(() => validateContent(broken)).toThrow(/unknown recipe lasagne/);
  });

  it('catches a soda machine with a flavour the glass does not have', () => {
    const c = loadContent();
    const stations = c.stations.map((s) => (s.id === 'soda_coke' ? { ...s, variant: 'fanta' } : s));
    expect(() => validateContent({ ...c, stations })).toThrow(/glass has no state fanta/);
  });
});
