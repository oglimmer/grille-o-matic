import { describe, expect, it } from 'vitest';
import { bubbleHtml } from '../src/render/guestView';
import { loadContent } from '../src/sim/content';
import type { Guest } from '../src/sim/state';

describe('guest speech bubble', () => {
  it('has an icon for every dish and a dot for every sauce and drink', () => {
    const c = loadContent();
    const recipes = c.recipes.map((r) => r.id);
    const sauces = ['ketchup', 'senf', 'mayo'];
    for (const r of recipes.filter((x) => !x.startsWith('soda_'))) {
      const html = bubbleHtml({ dishes: [{ recipe: r, extras: sauces }], drink: null });
      expect(html).not.toContain('🍽️');
      expect(html).not.toContain('#999');
    }
    const drinks = recipes.filter((r) => r.startsWith('soda_'));
    for (const d of drinks) expect(bubbleHtml({ dishes: [], drink: d })).not.toContain('#999');
  });
});

describe('guests after serving', async () => {
  const { World } = await import('../src/sim/world');
  const { afterServe, SEATS, EAT_TIME, TABLES } = await import('../src/sim/guests');
  const guest = (id: number): Guest => ({
    id,
    order: { dishes: [], drink: null },
    phase: 'waiting',
    x: 0,
    z: 5.2,
    spot: 0,
    patience: 50,
    patienceMax: 50,
  });

  it('walks to a free seat, eats, then leaves and frees the seat, never crossing a table', () => {
    const w = new World(loadContent(), 1, 1);
    w.state.shiftOver = true; // no new guests
    const g = guest(1);
    w.state.guests = [g];
    afterServe(w.state, g);
    expect(g.phase).toBe('seating');
    const seat = SEATS[g.seat!]!;
    const phases = new Set<string>();
    for (let t = 0; t < EAT_TIME + 30 && w.state.guests.length; t += 1 / 30) {
      w.update(1 / 30);
      const cur = w.state.guests[0];
      if (!cur) break;
      phases.add(cur.phase);
      if (cur.phase === 'eating') expect([cur.x, cur.z]).toEqual([seat.x, seat.z]);
      for (const [tx, tz] of TABLES)
        expect(Math.hypot(cur.x - tx, cur.z - tz)).toBeGreaterThan(0.45);
    }
    expect([...phases]).toEqual(['seating', 'eating', 'leaving']);
    expect(w.state.guests).toHaveLength(0);
  });

  it('leaves at once when every seat is taken', () => {
    const w = new World(loadContent(), 1, 1);
    w.state.guests = SEATS.map((_, i) => ({ ...guest(i), phase: 'eating' as const, seat: i }));
    const g = guest(99);
    w.state.guests.push(g);
    afterServe(w.state, g);
    expect(g.phase).toBe('leaving');
  });
});

describe('dishes per order', async () => {
  const { makeOrder } = await import('../src/sim/guests');
  const { makeDb } = await import('../src/sim/items');
  const c = loadContent();
  const db = makeDb(c);
  const day4 = c.difficulty.find((d) => d.day === 4)!;
  const day = (mode?: 'easy' | 'medium' | 'hard') =>
    ({ menu: c.menu[0]!.recipes, difficulty: day4, mode }) as never;
  const always = () => 0;
  it('is always 1 dish on easy, up to the max on medium and hard', () => {
    expect(makeOrder(db, day(), always).dishes).toHaveLength(1);
    expect(makeOrder(db, day('easy'), always).dishes).toHaveLength(1);
    expect(makeOrder(db, day('medium'), always).dishes).toHaveLength(day4.dishes.medium.max);
    expect(makeOrder(db, day('hard'), always).dishes).toHaveLength(day4.dishes.hard.max);
    expect(makeOrder(db, day('hard'), () => 0.99).dishes).toHaveLength(1);
  });
});
