import { SAUCE_SETS, type Content, type Mode } from './content';
import { atCounter, stepGuests, type Rng } from './guests';
import { itemLabel, makeDb, sauceAt, type Db } from './items';
import { clampToFloor } from './pathing';
import { STALE_AFTER } from './orders';
import { applyAction, stepRobot } from './robot';
import type { Command, Order, SimEvent, State } from './state';
import { stepStations } from './stations';

export const STEP = 1 / 30;
const FIRST_GUEST_AFTER = 3;

export interface DayRules {
  day: number;
  difficulty: Content['difficulty'][number];
  menu: string[];
  /** Recipes on today's menu that were not on yesterday's. */
  newToday: string[];
  /** Tutorial (day 0): every guest orders this. */
  fixedOrder?: Order;
  /** Training mode: the recipe to cook. No guests, no shift clock. */
  training?: string;
  /** Game mode; unset means easy (1 dish per order). */
  mode?: Mode;
}

/** Day 0: one patient guest who wants one hotdog (ui/tutorial.ts guides the player). */
export const TUTORIAL_ORDER: Order = {
  dishes: [{ recipe: 'hotdog', extras: [] }],
  drink: null,
};

/** The entry for a day, or the last one before it (days past the data reuse the hardest day). */
function forDay<T extends { day: number }>(list: T[], day: number): T {
  const sorted = [...list].sort((a, b) => a.day - b.day);
  const hit = sorted.filter((x) => x.day <= day).pop() ?? sorted[0];
  if (!hit) throw new Error('no day data');
  return hit;
}

export function mulberry32(seed: number): Rng {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function slowBurn(content: Content, k: number): Content {
  const c = structuredClone(content);
  for (const it of c.items)
    for (const st of Object.values(it.states))
      for (const p of Object.values(st.process ?? {})) if (p.to === 'burnt') p.time *= k;
  return c;
}

export class World {
  /** Kept as one object across resets: the views hold on to it. */
  readonly db: Db;
  day!: DayRules;
  state!: State;
  /** Game mode for the next reset. */
  mode: Mode = 'easy';
  private readonly content: Content;
  private rng!: Rng;
  private acc = 0;
  private events: SimEvent[] = [];
  private emit = (e: SimEvent) => void this.events.push(e);

  /** `training`: a dish recipe id; the world then runs training mode (see DayRules.training). */
  constructor(content: Content, day = 1, seed = 1, training?: string) {
    this.content = content;
    this.db = makeDb(content);
    this.reset(day, seed, training);
  }

  /** Start over with a new day or training run, in place (no page reload, the views stay). */
  reset(day = 1, seed = 1, training?: string) {
    const content = this.content;
    // Tutorial: burning and going stale take 100x longer, so nothing is lost while learning.
    Object.assign(this.db, makeDb(day === 0 ? slowBurn(content, 100) : content));
    if (day === 0) this.db.staleAfter = STALE_AFTER * 100;
    else delete this.db.staleAfter;
    this.rng = mulberry32(seed);
    this.acc = 0;
    this.events.length = 0;
    this.day =
      day === 0
        ? {
            day,
            // shortcut: one guest, no time pressure; huge spawn interval = no second guest.
            difficulty: {
              ...forDay(content.difficulty, 1),
              shiftSeconds: 3600,
              maxGuests: 1,
              patience: 3000,
              spawnInterval: [9999, 9999],
            },
            menu: ['hotdog'],
            newToday: [],
            fixedOrder: TUTORIAL_ORDER,
          }
        : training
          ? {
              day,
              difficulty: {
                ...forDay(content.difficulty, day),
                shiftSeconds: Infinity,
                maxGuests: 0,
              },
              menu: [training],
              newToday: [],
              training,
            }
          : {
              day,
              mode: this.mode,
              difficulty: forDay(content.difficulty, day),
              menu: forDay(content.menu, day).recipes,
              newToday: forDay(content.menu, day).recipes.filter(
                (r) => day > 1 && !forDay(content.menu, day - 1).recipes.includes(r),
              ),
            };
    this.state = {
      time: 0,
      nextUid: 1,
      robot: { x: 0, z: 0, heading: 0, tray: null, fridge: [], queue: [], current: null },
      stations: Object.fromEntries(content.stations.map((s) => [s.id, []])),
      sauceSet: 0,
      guests: [],
      nextGuestId: 1,
      spawnIn: day === 0 ? 1 : FIRST_GUEST_AFTER,
      score: 0,
      stats: { served: 0, lost: 0, burnt: 0, wasted: 0, tips: 0 },
      shiftOver: false,
      ended: false,
      training: training ? { recipe: training } : null,
    };
  }

  /** Real time fed in but not simulated yet (< STEP); the renderer adds it to look smooth. */
  get lag() {
    return this.acc;
  }

  /** Feed real time; the sim advances in fixed steps. */
  update(realDt: number) {
    this.acc += Math.min(realDt, 0.25);
    while (this.acc >= STEP) {
      this.step(STEP);
      this.acc -= STEP;
    }
  }

  step(dt: number) {
    const s = this.state;
    if (s.ended) return;
    s.time += dt;
    stepStations(s, this.db, dt, this.emit);
    stepRobot(s, this.db, dt, this.emit);
    stepGuests(s, this.db, this.day, this.rng, dt, this.emit);
    if (!s.shiftOver && s.time >= this.day.difficulty.shiftSeconds) {
      s.shiftOver = true;
      this.emit({ type: 'shiftOver' });
    }
    if (s.shiftOver && s.guests.length === 0) {
      s.ended = true;
      this.emit({ type: 'shiftEnded' });
    }
  }

  get timeLeft() {
    return Math.max(0, this.day.difficulty.shiftSeconds - this.state.time);
  }

  queueFull() {
    const r = this.state.robot;
    return r.queue.length + (r.current ? 1 : 0) >= this.db.content.robot.commandQueueSize;
  }

  enqueue(cmd: Command): string | null {
    if (this.queueFull()) return 'command queue is full';
    this.state.robot.queue.push(cmd);
    return null;
  }

  /**
   * Free mode: drive to a floor point now. Replaces queued and running drives (not station work),
   * so clicking again changes the target instead of filling the queue.
   */
  goto(x: number, z: number): string | null {
    const r = this.state.robot;
    r.queue = r.queue.filter((c) => c.action !== 'goto');
    const to = clampToFloor(x, z);
    const cmd: Command = { action: 'goto', station: '', to, label: 'Drive' };
    if (r.current?.cmd.action === 'goto') r.current = null; // restarts from where the robot is now
    return this.enqueue(cmd);
  }

  cancel(index: number) {
    this.state.robot.queue.splice(index, 1);
  }

  drainEvents(): SimEvent[] {
    return this.events.splice(0);
  }

  /**
   * Commands that make sense at this station after the queued commands have run.
   * Cooking timers are not predicted: a queued "take" from a pan is valid whatever the state.
   */
  /** The state after the running and queued commands are done (cooking timers not included). */
  private predict(): State {
    const pred = structuredClone(this.state);
    const r = pred.robot;
    for (const c of [...(r.current ? [r.current.cmd] : []), ...r.queue])
      applyAction(pred, this.db, c, () => {});
    return pred;
  }

  /** Error text if this command would fail after the queue, else null. */
  check(cmd: Command): string | null {
    if (this.queueFull()) return 'command queue is full';
    return applyAction(this.predict(), this.db, cmd, () => {});
  }

  options(stationId: string): Command[] {
    const st = this.db.station.get(stationId);
    if (!st || this.queueFull()) return [];
    const noop = () => {};
    const pred = this.predict();
    const r = pred.robot;

    const out: Command[] = [];
    const add = (cmd: Command) => {
      if (out.some((o) => o.label === cmd.label)) return;
      if (applyAction(structuredClone(pred), this.db, cmd, noop) === null) out.push(cmd);
    };
    const station = { station: st.id };
    for (const action of st.actions) {
      if (action === 'take') {
        if (st.type === 'tray_dispenser') add({ ...station, action, label: 'Take tray' });
        else if (st.type === 'fridge' || st.type === 'pantry')
          for (const it of this.db.content.items
            .filter((i) => i.source === st.id)
            .sort((a, b) => a.name.localeCompare(b.name)))
            add({ ...station, action, item: it.id, label: `Take ${it.name}` });
        else if (st.type === 'sauce')
          add({
            ...station,
            action,
            label: `Add ${sauceAt(pred, this.db, st.id)?.name ?? 'sauce'}`,
          });
        else
          for (const it of pred.stations[st.id] ?? [])
            add({ ...station, action, uid: it.uid, label: `Take ${itemLabel(this.db, it)}` });
      } else if (action === 'put') {
        const verb = st.type === 'trash' ? 'Throw away' : 'Put';
        for (const it of [...r.fridge, ...(r.tray?.stack ?? [])])
          add({ ...station, action, uid: it.uid, label: `${verb} ${itemLabel(this.db, it)}` });
      } else if (action === 'fill') {
        add({
          ...station,
          action,
          label: `Fill glass: ${this.db.content.recipes.find((r) => r.id === st.id)?.name ?? st.variant}`,
        });
      } else if (action === 'serve') {
        if (pred.training) {
          const name = this.db.recipe.get(pred.training.recipe)?.name ?? pred.training.recipe;
          add({ ...station, action, label: `Serve ${name}` });
        }
        for (const g of pred.guests.filter(atCounter))
          add({ ...station, action, guest: g.id, label: `Serve guest #${g.id}` });
      } else if (action === 'toggle') {
        const next = { ...pred, sauceSet: (pred.sauceSet + 1) % SAUCE_SETS };
        const names = this.db.content.stations
          .filter((x) => x.type === 'sauce')
          .map((x) => sauceAt(next, this.db, x.id)?.name);
        add({ ...station, action, label: `Switch to ${names.join(', ')}` });
      } else if (action === 'clear') {
        add({ ...station, action, label: 'Empty the tray' });
      }
    }
    return out;
  }
}
