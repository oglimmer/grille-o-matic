import { describe, expect, it } from 'vitest';
import { FOOD_VISUALS } from '../src/render/food';
import { loadContent } from '../src/sim/content';

describe('food shapes', () => {
  it('every visual id in data/items.json has a shape (no box fallback)', () => {
    const visuals = loadContent().items.flatMap((i) => Object.values(i.visual));
    expect(visuals.filter((v) => !FOOD_VISUALS.includes(v))).toEqual([]);
  });
});
