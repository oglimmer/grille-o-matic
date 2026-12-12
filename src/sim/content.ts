import { z } from 'zod';
import stationsJson from '../../data/stations.json';
import itemsJson from '../../data/items.json';
import recipesJson from '../../data/recipes.json';
import menuJson from '../../data/menu.json';
import difficultyJson from '../../data/difficulty.json';
import robotJson from '../../data/robot.json';

const Vec3 = z.tuple([z.number(), z.number(), z.number()]);
const Vec2 = z.tuple([z.number(), z.number()]);
const Range = z.tuple([z.number(), z.number()]).refine(([a, b]) => a <= b, 'min > max');

export const StationType = z.enum([
  'tray_dispenser',
  'delivery_counter',
  'pantry',
  'fridge',
  'wash',
  'cutting',
  'fryer',
  'pan',
  'oven',
  'pot',
  'sauce',
  /** Next to the sauces: switches every sauce dispenser to its other sauce. */
  'switch',
  'soda',
  'trash',
]);

export const Station = z.object({
  id: z.string(),
  type: StationType,
  variant: z.string().nullable(),
  position: Vec3,
  rotationY: z.number(),
  standSpot: Vec2,
  interactPoint: Vec3,
  capacity: z.number().int().min(0),
  /** true: the robot stays and works while the item is processed (wash, cut). */
  attended: z.boolean(),
  actions: z.array(z.enum(['take', 'put', 'fill', 'serve', 'clear', 'toggle'])).min(1),
  camera: z.object({ offset: Vec3, lookAt: Vec3 }).optional(),
});

/** While an item sits in a station of this type, it turns into `to` after `time` seconds. */
const Process = z.object({ to: z.string(), time: z.number().positive() });

export const Item = z.object({
  id: z.string(),
  name: z.string(),
  /** Station id that hands out this item. A sauce dispenser has one item per sauce set. */
  source: z.string(),
  initial: z.string(),
  states: z.record(
    z.string(),
    z.object({ process: z.partialRecord(StationType, Process).optional() }),
  ),
  /** state -> model id in assets/manifest.json */
  visual: z.record(z.string(), z.string()),
});

const Requirement = z.object({
  item: z.string(),
  state: z.string().optional(),
  optional: z.boolean().optional(),
});

export const Recipe = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(['dish', 'drink']),
  tray: z.array(Requirement),
  /** The order picks min..max of these (sauces, or the drink flavour). */
  extras: z
    .object({ from: z.array(z.string()).min(1), min: z.number().int(), max: z.number().int() })
    .optional(),
  price: z.number().positive(),
});

export const MenuDay = z.object({ day: z.number().int().positive(), recipes: z.array(z.string()) });

export const DifficultyDay = z.object({
  day: z.number().int().positive(),
  shiftSeconds: z.number().positive(),
  maxGuests: z.number().int().min(1).max(5),
  spawnInterval: Range,
  patience: z.number().positive(),
  /** Dishes per order in each game mode. Easy is always 1 dish. Each dish above 1 rolls extraChance. */
  dishes: z.record(
    z.enum(['medium', 'hard']),
    z.object({ max: z.number().int().min(1), extraChance: z.number().min(0).max(1) }),
  ),
  drinkChance: z.number().min(0).max(1),
});

export const MODES = ['easy', 'medium', 'hard'] as const;
export type Mode = (typeof MODES)[number];

export const Robot = z.object({
  /** Slots in the robot's mini fridge. Holds items in their initial (raw) state only. */
  miniFridgeSize: z.number().int().min(0),
  commandQueueSize: z.number().int().min(1),
});

export const Content = z.object({
  robot: Robot,
  stations: z.array(Station),
  items: z.array(Item),
  recipes: z.array(Recipe),
  menu: z.array(MenuDay),
  difficulty: z.array(DifficultyDay),
});

/** The sauce switch flips between this many sauce sets. */
export const SAUCE_SETS = 2;

export type Station = z.infer<typeof Station>;
export type Item = z.infer<typeof Item>;
export type Recipe = z.infer<typeof Recipe>;
export type Content = z.infer<typeof Content>;

/** Parse the shapes, then check that every id points at something real. Throws on the first list of problems. */
export function validateContent(raw: unknown): Content {
  const c = Content.parse(raw);
  const errors: string[] = [];
  const dupes = (kind: string, ids: string[]) =>
    ids
      .filter((id, i) => ids.indexOf(id) !== i)
      .forEach((id) => errors.push(`duplicate ${kind} ${id}`));
  dupes(
    'station',
    c.stations.map((s) => s.id),
  );
  dupes(
    'item',
    c.items.map((i) => i.id),
  );
  dupes(
    'recipe',
    c.recipes.map((r) => r.id),
  );

  const stations = new Set(c.stations.map((s) => s.id));
  const items = new Map(c.items.map((i) => [i.id, i]));
  const recipes = new Set(c.recipes.map((r) => r.id));

  for (const it of c.items) {
    if (!stations.has(it.source)) errors.push(`item ${it.id}: unknown source ${it.source}`);
    if (!it.states[it.initial]) errors.push(`item ${it.id}: unknown initial state ${it.initial}`);
    for (const [state, def] of Object.entries(it.states)) {
      if (!it.visual[state]) errors.push(`item ${it.id}: no visual for state ${state}`);
      for (const p of Object.values(def.process ?? {}))
        if (p && !it.states[p.to]) errors.push(`item ${it.id}: ${state} -> unknown state ${p.to}`);
    }
  }
  for (const r of c.recipes) {
    for (const req of r.tray) {
      const it = items.get(req.item);
      if (!it) errors.push(`recipe ${r.id}: unknown item ${req.item}`);
      else if (req.state && !it.states[req.state])
        errors.push(`recipe ${r.id}: item ${req.item} has no state ${req.state}`);
    }
    if (r.extras) {
      r.extras.from.forEach(
        (id) => items.has(id) || errors.push(`recipe ${r.id}: unknown extra ${id}`),
      );
      if (r.extras.min > r.extras.max) errors.push(`recipe ${r.id}: extras min > max`);
    }
  }
  const glass = items.get('glass');
  if (!glass) errors.push('item glass is missing');
  for (const s of c.stations)
    if (s.type === 'soda' && !(s.variant && glass?.states[s.variant]))
      errors.push(`station ${s.id}: glass has no state ${s.variant}`);
  for (const s of c.stations.filter((x) => x.type === 'sauce'))
    if (c.items.filter((i) => i.source === s.id).length !== SAUCE_SETS)
      errors.push(`station ${s.id}: needs ${SAUCE_SETS} sauces, one per set`);
  for (const m of c.menu)
    m.recipes.forEach(
      (id) => recipes.has(id) || errors.push(`menu day ${m.day}: unknown recipe ${id}`),
    );

  if (errors.length) throw new Error(`content invalid:\n${errors.join('\n')}`);
  return c;
}

export function loadContent(): Content {
  return validateContent({
    stations: stationsJson,
    items: itemsJson,
    recipes: recipesJson,
    menu: menuJson,
    difficulty: difficultyJson,
    robot: robotJson,
  });
}
