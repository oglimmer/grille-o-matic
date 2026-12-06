import { describe, expect, it } from 'vitest';
import { loadContent } from '../src/sim/content';
import { newItem } from '../src/sim/items';
import { scoreTray } from '../src/sim/orders';
import type { Command, Guest, ItemInst, Tray } from '../src/sim/state';
import { World } from '../src/sim/world';

const content = loadContent();
const quietWorld = () => {
  const w = new World(content, 1, 42);
  w.state.spawnIn = 1e9; // no random guests
  return w;
};
const run = (w: World, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 30) w.step(1 / 30);
};
const item = (w: World, id: string, state?: string): ItemInst => {
  const it = newItem(w.state, w.db.item.get(id)!);
  if (state) it.state = state;
  return it;
};
const addGuest = (w: World, order: Guest['order']): Guest => {
  const g: Guest = {
    id: 99,
    order,
    phase: 'waiting',
    x: 0,
    z: 5,
    spot: 0,
    patience: 100,
    patienceMax: 100,
  };
  w.state.guests.push(g);
  return g;
};

describe('cooking and burning', () => {
  it('a patty cooks after 8 s on the pan and burns 6 s later', () => {
    const w = quietWorld();
    const patty = item(w, 'patty');
    w.state.stations.pan_1!.push(patty);
    run(w, 7.9);
    expect(patty.state).toBe('raw');
    run(w, 0.2);
    expect(patty.state).toBe('cooked');
    run(w, 6);
    expect(patty.state).toBe('burnt');
    expect(w.state.stats.burnt).toBe(1);
  });

  it('nothing changes outside a station', () => {
    const w = quietWorld();
    w.state.robot.fridge.push(item(w, 'patty'));
    run(w, 60);
    expect(w.state.robot.fridge[0]!.state).toBe('raw');
  });

  it('the robot washes lettuce at the attended sink', () => {
    const w = quietWorld();
    const lettuce = item(w, 'lettuce');
    w.state.robot.fridge.push(lettuce);
    w.enqueue({ action: 'put', station: 'wash_table', uid: lettuce.uid });
    run(w, 10);
    expect(lettuce.state).toBe('washed');
    expect(w.state.stations.wash_table).toContain(lettuce);
  });
});

describe('recipe matching', () => {
  const tray = (w: World, items: ItemInst[], glass = 'empty'): Tray => ({
    stack: items,
    glass: item(w, 'glass', glass),
  });

  it('a correct burger with sauce and drink pays price + tip', () => {
    const w = quietWorld();
    const t = tray(
      w,
      [item(w, 'bun'), item(w, 'patty', 'cooked'), item(w, 'ketchup'), item(w, 'tomato', 'cut')],
      'coke',
    );
    const r = scoreTray(
      w.db,
      { dishes: [{ recipe: 'burger', extras: ['ketchup'] }], drink: 'soda_coke' },
      t,
      0,
      1,
    );
    expect(r).toMatchObject({ pay: 8, tip: 4, penalty: 0, total: 12, missing: [], wrong: [] });
  });

  it('burnt patty, missing sauce and wrong drink are mistakes', () => {
    const w = quietWorld();
    const t = tray(w, [item(w, 'bun'), item(w, 'patty', 'burnt')], 'sprite');
    const r = scoreTray(
      w.db,
      { dishes: [{ recipe: 'burger', extras: ['mayo'] }], drink: 'soda_coke' },
      t,
      0,
      0.5,
    );
    expect(r.missing).toEqual(['Burger', 'Coke']);
    expect(r.wrong).toHaveLength(3); // bun, burnt patty, sprite
    expect(r.total).toBe(0);
  });

  it('an item that left its station over 30 s ago is stale', () => {
    const w = quietWorld();
    const fries = item(w, 'potato', 'fried');
    fries.leftAt = 0;
    const r = scoreTray(
      w.db,
      { dishes: [{ recipe: 'fries', extras: [] }], drink: null },
      tray(w, [fries]),
      31,
      0,
    );
    expect(r).toMatchObject({ pay: 3, stale: 1, total: 2 });
  });
});

describe('command queue', () => {
  it('holds at most 4 commands, counting the running one', () => {
    const w = quietWorld();
    const cmd: Command = { action: 'take', station: 'tray_dispenser' };
    for (let i = 0; i < 4; i++) expect(w.enqueue(cmd)).toBeNull();
    expect(w.enqueue(cmd)).toMatch(/full/);
    w.step(1 / 30); // first one starts running
    expect(w.enqueue(cmd)).toMatch(/full/);
  });

  it('take tray, fill coke, serve: guest pays', () => {
    const w = quietWorld();
    const g = addGuest(w, { dishes: [], drink: 'soda_coke' });
    w.enqueue({ action: 'take', station: 'tray_dispenser' });
    w.enqueue({ action: 'fill', station: 'soda_coke' });
    w.enqueue({ action: 'serve', station: 'delivery_counter', guest: g.id });
    run(w, 20);
    expect(w.state.stats.served).toBe(1);
    expect(w.state.score).toBeGreaterThan(2);
    expect(w.state.robot.tray).toBeNull();
    const events = w.drainEvents().map((e) => e.type);
    expect(events.filter((t) => t === 'commandDone')).toHaveLength(3);
  });

  it('a command that is no longer possible fails and the next one runs', () => {
    const w = quietWorld();
    w.enqueue({ action: 'fill', station: 'soda_coke' }); // no tray yet
    w.enqueue({ action: 'take', station: 'tray_dispenser' });
    run(w, 15);
    expect(w.drainEvents().map((e) => e.type)).toEqual(['commandFailed', 'commandDone']);
    expect(w.state.robot.tray).not.toBeNull();
  });
});

describe('move to tray', () => {
  it('moves a raw bun from the mini fridge onto the tray without driving', () => {
    const w = quietWorld();
    const bun = item(w, 'bun');
    w.state.robot.fridge.push(bun);
    const cmd = { action: 'move' as const, station: '', uid: bun.uid };
    expect(w.check(cmd)).toMatch(/needs a tray/);
    w.enqueue({ action: 'take', station: 'tray_dispenser' });
    expect(w.check(cmd)).toBeNull(); // counts the queued tray
    w.enqueue(cmd);
    run(w, 10);
    const { x, z } = w.state.robot;
    expect(w.state.robot.tray?.stack).toContain(bun);
    expect(w.state.robot.fridge).toHaveLength(0);
    expect([x, z]).toEqual(w.db.station.get('tray_dispenser')!.standSpot);
  });
});

describe('menu options', () => {
  it('counts queued commands: after a queued "take tray", sauce is offered', () => {
    const w = quietWorld();
    expect(w.options('sauce_mayo')).toEqual([]);
    w.enqueue({ action: 'take', station: 'tray_dispenser' });
    expect(w.options('sauce_mayo').map((c) => c.label)).toEqual(['Add mayo']);
  });

  it('offers only items that can go into the station', () => {
    const w = quietWorld();
    w.state.robot.fridge.push(item(w, 'patty'), item(w, 'patty'), item(w, 'bun'));
    expect(w.options('pan_1').map((c) => c.label)).toEqual(['Put patty (raw)']);
  });

  it('the fridge offers nothing when the mini fridge is full', () => {
    const w = quietWorld();
    for (let i = 0; i < 10; i++) w.state.robot.fridge.push(item(w, 'cheese'));
    expect(w.options('fridge')).toEqual([]);
  });
});

describe('shift', () => {
  it('a full shift runs headless and ends with lost guests if nobody cooks', () => {
    const w = new World(content, 1, 7);
    run(w, 600);
    expect(w.state.ended).toBe(true);
    expect(w.state.stats.lost).toBeGreaterThan(0);
  });
});

describe('free mode: goto', () => {
  const run = (w: World, s: number) => {
    for (let t = 0; t < s; t += 1 / 30) w.update(1 / 30);
  };

  it('drives to the floor point and does nothing else', () => {
    const w = new World(loadContent(), 1, 42);
    expect(w.goto(2, 1)).toBeNull();
    run(w, 3);
    expect(w.state.robot.x).toBeCloseTo(2, 5);
    expect(w.state.robot.z).toBeCloseTo(1, 5);
    expect(w.state.robot.current).toBeNull();
  });

  it('keeps the target on the free floor (never into a wall or station)', () => {
    const w = new World(loadContent(), 1, 42);
    w.goto(50, -50);
    run(w, 10);
    expect(w.state.robot.x).toBeCloseTo(4.4, 5);
    expect(w.state.robot.z).toBeCloseTo(-2.5, 5);
  });

  it('a new click changes the target instead of filling the queue', () => {
    const w = new World(loadContent(), 1, 42);
    w.goto(3, 0);
    run(w, 0.5);
    for (let i = 0; i < 10; i++) expect(w.goto(-3, 0)).toBeNull();
    expect(w.state.robot.queue.length).toBe(1);
    run(w, 6);
    expect(w.state.robot.x).toBeCloseTo(-3, 5);
  });
});

describe('day rules', () => {
  it('names the dishes that are new today', () => {
    expect(new World(loadContent(), 1, 1).day.newToday).toEqual([]);
    expect(new World(loadContent(), 2, 1).day.newToday).toEqual(['hotdog']);
    expect(new World(loadContent(), 4, 1).day.newToday).toEqual(['pizza']);
    expect(new World(loadContent(), 9, 1).day.newToday).toEqual([]); // past the data: same as day 4
  });
});
