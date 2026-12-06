import type { Content, Item, Recipe, Station } from './content';
import type { ItemInst, State } from './state';

/** Content with id lookups. */
export interface Db {
  content: Content;
  station: Map<string, Station>;
  item: Map<string, Item>;
  recipe: Map<string, Recipe>;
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

export const nameOf = (id: string) => id.replace(/_/g, ' ');

export function itemLabel(db: Db, it: ItemInst): string {
  const def = db.item.get(it.id);
  const multi = def && Object.keys(def.states).length > 1;
  return multi ? `${nameOf(it.id)} (${it.state})` : nameOf(it.id);
}

export function visualOf(db: Db, it: ItemInst): string {
  return db.item.get(it.id)?.visual[it.state] ?? it.id;
}
