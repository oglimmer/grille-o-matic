import { describe, expect, it } from 'vitest';
import { loadContent } from '../src/sim/content';
import { newItem, prepSteps } from '../src/sim/items';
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
  it('a raw Hamburger fries after 6 s on the pan and burns 18 s later', () => {
    const w = quietWorld();
    const patty = item(w, 'hamburger');
    w.state.stations.pan_1!.push(patty);
    run(w, 5.9);
    expect(patty.state).toBe('raw');
    run(w, 0.2);
    expect(patty.state).toBe('fried');
    run(w, 17.8);
    expect(patty.state).toBe('fried');
    run(w, 0.3);
    expect(patty.state).toBe('burnt');
    expect(w.state.stats.burnt).toBe(1);
  });

  it('nothing changes outside a station', () => {
    const w = quietWorld();
    w.state.robot.fridge.push(item(w, 'hamburger'));
    run(w, 60);
    expect(w.state.robot.fridge[0]!.state).toBe('raw');
  });

  it('the robot washes Salat at the attended sink', () => {
    const w = quietWorld();
    const lettuce = item(w, 'salat');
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

  it('a correct hotdog with drink pays price + tip', () => {
    const w = quietWorld();
    const t = tray(
      w,
      [item(w, 'broetchen', 'cut'), item(w, 'frankfurter', 'boiled'), item(w, 'senf')],
      'coke',
    );
    const r = scoreTray(
      w.db,
      { dishes: [{ recipe: 'hotdog', extras: [] }], drink: 'soda_coke' },
      t,
      0,
      1,
    );
    expect(r).toMatchObject({ pay: 6, tip: 3, penalty: 0, total: 9, missing: [], wrong: [] });
  });

  it("Oli's Brunch needs two Brötchen", () => {
    const w = quietWorld();
    const parts = [
      item(w, 'broetchen', 'cut'),
      item(w, 'roastbeef', 'cut'),
      item(w, 'kaese', 'cut'),
      item(w, 'tomate', 'cut'),
      item(w, 'senf'),
    ];
    const order = { dishes: [{ recipe: 'olis_brunch', extras: [] }], drink: null };
    expect(scoreTray(w.db, order, tray(w, parts), 0, 0).missing).toEqual(["Oli's Brunch"]);
    const two = scoreTray(w.db, order, tray(w, [...parts, item(w, 'broetchen', 'cut')]), 0, 0);
    expect(two).toMatchObject({ pay: 6, penalty: 0 });
  });

  it('burnt sausage, missing Senf and wrong drink are mistakes', () => {
    const w = quietWorld();
    const t = tray(w, [item(w, 'broetchen', 'cut'), item(w, 'frankfurter', 'burnt')], 'sprite');
    const r = scoreTray(
      w.db,
      { dishes: [{ recipe: 'hotdog', extras: [] }], drink: 'soda_coke' },
      t,
      0,
      0.5,
    );
    expect(r.missing).toEqual(['Hotdog', 'Coke']);
    expect(r.wrong).toHaveLength(3); // Brötchen, burnt Frankfurter, sprite
    expect(r.total).toBe(0);
  });

  it('hot food that left its station over 60 s ago is cold', () => {
    const w = quietWorld();
    const fries = item(w, 'pommes', 'deep-fried');
    fries.hotAt = 0;
    const order = { dishes: [{ recipe: 'frites_mayo', extras: [] }], drink: null };
    const at = (t: number) => scoreTray(w.db, order, tray(w, [fries, item(w, 'mayo')]), t, 0);
    expect(at(59)).toMatchObject({ pay: 3, stale: 0, total: 3 });
    expect(at(61)).toMatchObject({ pay: 3, stale: 1, total: 2 });
  });

  it('only food that was heated goes cold', () => {
    const w = quietWorld();
    const parts = [
      item(w, 'huehnerkeule', 'seasoned'),
      item(w, 'essiggurke', 'cut'),
      item(w, 'tomate', 'cut'),
      item(w, 'mayo'),
    ];
    const order = { dishes: [{ recipe: 'huehnerkeule', extras: [] }], drink: null };
    expect(scoreTray(w.db, order, tray(w, parts), 600, 0)).toMatchObject({ stale: 0, total: 5 });
    parts[0]!.hotAt = 0; // the leg came out of the oven at t = 0
    expect(scoreTray(w.db, order, tray(w, parts), 61, 0)).toMatchObject({ stale: 1, total: 4 });
  });

  it('the cold clock starts when food leaves the heat, and seasoning does not reset it', () => {
    const w = quietWorld();
    const leg = item(w, 'huehnerkeule', 'baked');
    w.state.stations.oven_1!.push(leg);
    w.state.robot.tray = tray(w, []);
    run(w, 5);
    w.enqueue({ action: 'take', station: 'oven_1', uid: leg.uid });
    run(w, 10);
    const tookAt = leg.hotAt!;
    expect(tookAt).toBeGreaterThan(5);
    w.enqueue({ action: 'put', station: 'cutting_table', uid: leg.uid });
    run(w, 10);
    w.enqueue({ action: 'take', station: 'cutting_table', uid: leg.uid });
    run(w, 10);
    expect(leg.state).toBe('seasoned');
    expect(w.state.robot.tray?.stack).toContain(leg);
    expect(leg.hotAt).toBe(tookAt);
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
  it('moves a raw Brötchen from the mini fridge onto the tray without driving', () => {
    const w = quietWorld();
    const bun = item(w, 'broetchen');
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
    expect(w.options('sauce_1')).toEqual([]);
    w.enqueue({ action: 'take', station: 'tray_dispenser' });
    expect(w.options('sauce_1').map((c) => c.label)).toEqual(['Add Mayo']);
  });

  it('the sauce switch flips every dispenser to its other sauce and back', () => {
    const w = quietWorld();
    const [toggle] = w.options('sauce_switch');
    expect(toggle?.label).toBe('Switch to Weiße Soße, Jägersoße, Käsesoße');
    w.enqueue({ action: 'take', station: 'tray_dispenser' });
    w.enqueue(toggle!);
    expect(w.options('sauce_2').map((c) => c.label)).toEqual(['Add Jägersoße']); // counts the queue
    w.enqueue({ action: 'take', station: 'sauce_2' });
    run(w, 20);
    expect(w.state.robot.tray?.stack.map((i) => i.id)).toEqual(['jaegersosse']);
    expect(w.options('sauce_switch')[0]?.label).toBe('Switch to Mayo, Ketchup, Senf');
  });

  it('offers only items that can go into the station', () => {
    const w = quietWorld();
    w.state.robot.fridge.push(
      item(w, 'kotelett', 'cut'),
      item(w, 'kotelett', 'cut'),
      item(w, 'kotelett'),
    );
    expect(w.options('pan_1').map((c) => c.label)).toEqual(['Put Kotelett (cut)']);
  });

  it('the fridge offers nothing when the mini fridge is full', () => {
    const w = quietWorld();
    for (let i = 0; i < 10; i++) w.state.robot.fridge.push(item(w, 'kaese'));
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
    expect(new World(loadContent(), 2, 1).day.newToday).toEqual([
      'hotdog',
      'ei_zwiebel_broetchen',
      'spiesschen_burger',
      'hamburger_einfach',
    ]);
    expect(new World(loadContent(), 4, 1).day.newToday).toContain('herzhaftes_dinner');
    expect(new World(loadContent(), 9, 1).day.newToday).toEqual([]); // past the data: same as day 4
  });
});

describe('recipe book', () => {
  it('lists the prep steps of an item in order', () => {
    const w = quietWorld();
    expect(prepSteps(w.db, 'kotelett', 'seasoned')).toEqual([
      { state: 'cut', station: 'cutting', time: 3 },
      { state: 'fried', station: 'pan', time: 10 },
      { state: 'seasoned', station: 'cutting', time: 2 },
    ]);
    expect(prepSteps(w.db, 'broetchen', 'raw')).toEqual([]);
  });

  it('can reach the tray state of every dish part', () => {
    const w = quietWorld();
    for (const r of w.db.content.recipes.filter((r) => r.kind === 'dish'))
      for (const req of r.tray) {
        const def = w.db.item.get(req.item)!;
        if (!req.state || req.state === def.initial) continue;
        expect(prepSteps(w.db, req.item, req.state).length, `${r.id}: ${req.item}`).toBeGreaterThan(
          0,
        );
      }
  });
});

describe('tutorial timers', () => {
  it('burning and stale take 100x longer on day 0 only', () => {
    const burn = (w: World) => w.db.item.get('hamburger')!.states.fried!.process!.pan!.time;
    const t0 = new World(content, 0);
    const t1 = new World(content, 1);
    expect(burn(t0)).toBe(burn(t1) * 100);
    expect(t0.db.staleAfter).toBe(6000);
    expect(t1.db.staleAfter).toBeUndefined();
  });
});

describe('training', () => {
  const trainWorld = () => new World(content, 2, 42, 'hotdog');
  const hotdog = (w: World) => [
    item(w, 'broetchen', 'cut'),
    item(w, 'frankfurter', 'boiled'),
    item(w, 'senf'),
  ];
  const serve = (w: World, stack: ItemInst[]) => {
    w.state.robot.tray = { stack, glass: item(w, 'glass', 'empty') };
    expect(w.options('delivery_counter').map((c) => c.label)).toEqual(['Serve Hotdog']);
    w.enqueue(w.options('delivery_counter')[0]!);
    run(w, 20);
  };

  it('never sends guests and has no shift end', () => {
    const w = trainWorld();
    run(w, 900);
    expect(w.state.guests).toEqual([]);
    expect(w.state.shiftOver).toBe(false);
    expect(w.day.menu).toEqual(['hotdog']);
  });

  it('serving scores the tray against the dish and ends the run', () => {
    const w = trainWorld();
    run(w, 5);
    serve(w, hotdog(w));
    const t = w.state.training!;
    expect(t.result).toMatchObject({ pay: 4, penalty: 0, missing: [] });
    expect(t.time).toBeGreaterThan(5);
    expect(w.state.ended).toBe(true);
    expect(w.drainEvents().some((e) => e.type === 'trainingDone')).toBe(true);
  });

  it('reports what is missing or not in the recipe', () => {
    const w = trainWorld();
    serve(w, [item(w, 'broetchen', 'cut'), item(w, 'frankfurter', 'burnt'), item(w, 'senf')]);
    expect(w.state.training!.result).toMatchObject({
      pay: 0,
      missing: ['Hotdog'],
      wrong: expect.arrayContaining(['Frankfurter (burnt)']),
    });
    expect(w.state.training!.missing).toEqual(['Frankfurter (boiled)']);
  });
});

describe('reset', () => {
  it('starts a new run in place: fresh state, same db object, tutorial timings undone', () => {
    const w = new World(content, 0, 1);
    const db = w.db;
    const burn = () => w.db.item.get('frankfurter')!.states.boiled!.process!.pot!.time;
    const slow = burn();
    run(w, 10);
    w.reset(2, 1, 'hotdog');
    expect(w.db).toBe(db);
    expect(burn()).toBe(slow / 100);
    expect(w.db.staleAfter).toBeUndefined();
    expect(w.state.time).toBe(0);
    expect(w.state.guests).toEqual([]);
    expect(w.state.training).toEqual({ recipe: 'hotdog' });
    expect(w.day.menu).toEqual(['hotdog']);
    expect(w.drainEvents()).toEqual([]);
  });
});
