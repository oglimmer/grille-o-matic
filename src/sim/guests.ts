import type { Db } from './items';
import type { Emit, Order, State } from './state';
import type { DayRules } from './world';

/** Guest places at the counter, outside the kitchen (z > 4). */
export const SPOTS: [number, number][] = [-2.4, -1.2, 0, 1.2, 2.4].map((x) => [x, 5.2]);
export const DOOR: [number, number] = [6.5, 7];
export const GUEST_SPEED = 1.4;
/** Dining tables (render/scene.ts draws table_set models here); one chair each side, 0.5 m out. */
export const TABLES: [number, number][] = [-5.2, -3.2, -1.2].map((x) => [x, 6.9]);
export const SEATS: { x: number; z: number; facing: number }[] = TABLES.flatMap(([x, z]) => [
  { x: x - 0.5, z, facing: Math.PI / 2 }, // left chair, looks +x at the table
  { x: x + 0.5, z, facing: -Math.PI / 2 },
]);
export const EAT_TIME = 10;
/** Walking lane between the counter spots (z 5.2) and the tables, so guests never cross a table. */
export const AISLE_Z = 6.0;

/** Guests at the counter: they hold a counter spot and can be served. */
export const atCounter = (g: { phase: string }) => g.phase === 'arriving' || g.phase === 'waiting';

/** After serving: sit at a free seat and eat, or leave when all seats are taken. */
export function afterServe(s: State, g: State['guests'][number]) {
  const used = new Set(s.guests.filter((o) => o.seat !== undefined).map((o) => o.seat));
  const seat = SEATS.findIndex((_, i) => !used.has(i));
  if (seat < 0) g.phase = 'leaving';
  else {
    g.phase = 'seating';
    g.seat = seat;
    g.leg = 0;
  }
}

export type Rng = () => number;
export const between = (rng: Rng, [a, b]: [number, number]) => a + rng() * (b - a);
export const intBetween = (rng: Rng, [a, b]: [number, number]) =>
  a + Math.floor(rng() * (b - a + 1));
const pick = <T>(rng: Rng, xs: T[]): T => xs[Math.floor(rng() * xs.length)] as T;

export function makeOrder(db: Db, day: DayRules, rng: Rng): Order {
  if (day.fixedOrder) return structuredClone(day.fixedOrder);
  const recipes = day.menu.map((id) => db.recipe.get(id)).filter((r) => r !== undefined);
  const dishes = recipes.filter((r) => r.kind === 'dish');
  const drinks = recipes.filter((r) => r.kind === 'drink');
  const d = day.mode && day.mode !== 'easy' ? day.difficulty.dishes[day.mode] : undefined;
  let n = 1;
  while (d && n < d.max && rng() < d.extraChance) n++;
  const order: Order = { dishes: [], drink: null };
  for (let i = 0; i < n && dishes.length; i++) {
    const r = pick(rng, dishes);
    const pool = [...(r.extras?.from ?? [])];
    const k = r.extras ? intBetween(rng, [r.extras.min, Math.min(r.extras.max, pool.length)]) : 0;
    const extras: string[] = [];
    for (let j = 0; j < k; j++) extras.push(...pool.splice(Math.floor(rng() * pool.length), 1));
    order.dishes.push({ recipe: r.id, extras });
  }
  if (drinks.length && rng() < day.difficulty.drinkChance) order.drink = pick(rng, drinks).id;
  return order;
}

/** Walk the points in order; `g.leg` remembers progress. True at the last point. */
function follow(g: { x: number; z: number; leg?: number }, pts: [number, number][], step: number) {
  g.leg ??= 0;
  while (g.leg < pts.length && moveTo(g, pts[g.leg]!, step)) g.leg++;
  return g.leg >= pts.length;
}

function moveTo(g: { x: number; z: number }, [tx, tz]: [number, number], step: number) {
  const d = Math.hypot(tx - g.x, tz - g.z);
  if (d <= step) {
    g.x = tx;
    g.z = tz;
    return true;
  }
  g.x += ((tx - g.x) / d) * step;
  g.z += ((tz - g.z) / d) * step;
  return false;
}

export function stepGuests(s: State, db: Db, day: DayRules, rng: Rng, dt: number, emit: Emit) {
  const active = s.guests.filter(atCounter);
  if (!s.shiftOver) s.spawnIn -= dt;
  if (!s.shiftOver && s.spawnIn <= 0 && active.length < day.difficulty.maxGuests) {
    const used = new Set(active.map((g) => g.spot));
    const spot = SPOTS.findIndex((_, i) => !used.has(i));
    if (spot >= 0) {
      const p = day.difficulty.patience;
      s.guests.push({
        id: s.nextGuestId++,
        order: makeOrder(db, day, rng),
        phase: 'arriving',
        x: DOOR[0],
        z: DOOR[1],
        spot,
        patience: p,
        patienceMax: p,
      });
      s.spawnIn = between(rng, day.difficulty.spawnInterval);
    }
  }

  for (const g of s.guests) {
    const step = GUEST_SPEED * dt;
    if (g.phase === 'arriving' && moveTo(g, SPOTS[g.spot] ?? DOOR, step)) {
      g.phase = 'waiting';
      emit({ type: 'orderPlaced', guest: g });
    } else if (g.phase === 'waiting') {
      g.patience = Math.max(0, g.patience - dt);
      if (g.patience === 0) {
        g.phase = 'leaving';
        s.stats.lost++;
        emit({ type: 'guestLeft', guest: g });
      }
    } else if (g.phase === 'seating') {
      const seat = SEATS[g.seat ?? -1];
      if (
        !seat ||
        follow(
          g,
          [
            [seat.x, AISLE_Z],
            [seat.x, seat.z],
          ],
          step,
        )
      ) {
        g.phase = 'eating';
        g.eatLeft = EAT_TIME;
      }
    } else if (g.phase === 'eating') {
      g.eatLeft = (g.eatLeft ?? 0) - dt;
      if (g.eatLeft <= 0) {
        g.phase = 'leaving';
        g.leg = 0;
        delete g.seat; // the chair is free again
      }
    } else if (g.phase === 'leaving') {
      // From a table: back to the aisle first. From the counter: straight to the door.
      if (g.leg !== undefined) follow(g, [[g.x, AISLE_Z], [DOOR[0], AISLE_Z], DOOR], step);
      else moveTo(g, DOOR, step);
    }
  }
  s.guests = s.guests.filter((g) => !(g.phase === 'leaving' && g.x === DOOR[0] && g.z === DOOR[1]));
}
