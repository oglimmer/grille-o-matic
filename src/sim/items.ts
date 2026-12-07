import type { Content, Item, Recipe, Station } from './content';
import type { ItemInst, State } from './state';

/** Content with id lookups. */
export interface Db {
  content: Content;
  station: Map<string, Station>;
  item: Map<string, Item>;
  recipe: Map<string, Recipe>;
  /** Seconds before served food counts as stale; default STALE_AFTER. */
  staleAfter?: number;
}

export function makeDb(content: Content): Db {
  return {
    content,
    station: new Map(content.stations.map((s) => [s.id, s])),
    item: new Map(content.items.map((i) => [i.id, i])),
    recipe: new Map(content.recipes.map((r) => [r.id, r])),
  };
}

export function newItem(s: State, def: Item): ItemInst {
  return { uid: s.nextUid++, id: def.id, state: def.initial, timer: 0, leftAt: null };
}

export const nameOf = (db: Db, id: string) => db.item.get(id)?.name ?? id.replace(/_/g, ' ');

/** The sauce this dispenser gives now: its item for the current sauce set. */
export const sauceAt = (s: State, db: Db, stationId: string): Item | undefined =>
  db.content.items.filter((i) => i.source === stationId)[s.sauceSet];

export function itemLabel(db: Db, it: ItemInst): string {
  const def = db.item.get(it.id);
  const multi = def && Object.keys(def.states).length > 1;
  return multi ? `${nameOf(db, it.id)} (${it.state})` : nameOf(db, it.id);
}

export function visualOf(db: Db, it: ItemInst): string {
  return db.item.get(it.id)?.visual[it.state] ?? it.id;
}

export interface PrepStep {
  /** The state the step makes, e.g. 'cut' or 'fried'. */
  state: string;
  /** Station type that does it. */
  station: string;
  time: number;
}

/** The shortest chain of steps from an item's first state to `goal` (the recipe book). */
export function prepSteps(db: Db, id: string, goal: string): PrepStep[] {
  const def = db.item.get(id);
  if (!def) return [];
  const how = new Map<string, PrepStep & { from: string }>();
  const todo = [def.initial];
  while (todo.length && !how.has(goal)) {
    const cur = todo.shift()!;
    for (const [station, p] of Object.entries(def.states[cur]?.process ?? {})) {
      if (!p || p.to === def.initial || how.has(p.to)) continue;
      how.set(p.to, { state: p.to, station, time: p.time, from: cur });
      todo.push(p.to);
    }
  }
  const steps: PrepStep[] = [];
  for (let s = how.get(goal); s; s = how.get(s.from))
    steps.unshift({ state: s.state, station: s.station, time: s.time });
  return steps;
}
