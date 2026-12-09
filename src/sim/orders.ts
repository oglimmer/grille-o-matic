import type { Db } from './items';
import { nameOf } from './items';
import type { ItemInst, Order, ServeResult, Tray } from './state';

/** Seconds after leaving a heating station until hot food is cold (ItemInst.hotAt). */
export const STALE_AFTER = 60;
export const TIP_SHARE = 0.5;

type Pred = (i: ItemInst) => boolean;

/** Take one item per predicate out of a copy of the pool. Null if any is missing. */
function consume(pool: ItemInst[], preds: Pred[]): { rest: ItemInst[]; used: ItemInst[] } | null {
  const rest = [...pool];
  const used: ItemInst[] = [];
  for (const p of preds) {
    const i = rest.findIndex(p);
    if (i < 0) return null;
    used.push(...rest.splice(i, 1));
  }
  return { rest, used };
}

/** Training: the recipe parts not on the tray, e.g. "Frankfurter (boiled)". */
export function missingParts(db: Db, recipe: string, tray: Tray): string[] {
  const pool = [...tray.stack];
  const out: string[] = [];
  for (const q of db.recipe.get(recipe)?.tray.filter((p) => !p.optional) ?? []) {
    const i = pool.findIndex((it) => it.id === q.item && (!q.state || it.state === q.state));
    if (i >= 0) pool.splice(i, 1);
    else out.push(q.state ? `${nameOf(db, q.item)} (${q.state})` : nameOf(db, q.item));
  }
  return out;
}

/** Score a tray against an order. Rules: docs/rules.md "Scoring". */
export function scoreTray(
  db: Db,
  order: Order,
  tray: Tray,
  time: number,
  patienceLeft: number,
): ServeResult {
  let pool = [...tray.stack, tray.glass];
  const used: ItemInst[] = [];
  const missing: string[] = [];
  let pay = 0;

  const wanted = [
    ...order.dishes.map((d) => ({ recipe: d.recipe, extras: d.extras })),
    ...(order.drink ? [{ recipe: order.drink, extras: [] as string[] }] : []),
  ];
  for (const w of wanted) {
    const r = db.recipe.get(w.recipe);
    if (!r) continue;
    const req =
      (q: { item: string; state?: string }): Pred =>
      (i) =>
        i.id === q.item && (!q.state || i.state === q.state);
    const got = consume(pool, [
      ...r.tray.filter((q) => !q.optional).map(req),
      ...w.extras.map(
        (e): Pred =>
          (i) =>
            i.id === e,
      ),
    ]);
    if (!got) {
      missing.push(r.name);
      continue;
    }
    pool = got.rest;
    used.push(...got.used);
    for (const q of r.tray.filter((q) => q.optional)) {
      const opt = consume(pool, [req(q)]);
      if (opt) {
        pool = opt.rest;
        used.push(...opt.used);
      }
    }
    pay += r.price;
  }

  // The empty glass that comes with every tray is never a mistake.
  const wrong = pool.filter((i) => !(i.id === 'glass' && i.state === 'empty'));
  const stale = used.filter(
    (i) =>
      i.hotAt !== null && time - i.hotAt > (db.staleAfter ?? STALE_AFTER),
  ).length;
  const tip = Math.round(pay * TIP_SHARE * patienceLeft);
  const penalty = missing.length + wrong.length + stale;
  return {
    pay,
    tip,
    penalty,
    total: Math.max(0, pay + tip - penalty),
    missing,
    wrong: wrong.map((i) => `${nameOf(db, i.id)} (${i.state})`),
    stale,
  };
}
