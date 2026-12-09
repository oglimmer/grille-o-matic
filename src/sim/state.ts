// Plain-data sim state. Everything here must survive structuredClone (used for dry runs).

export interface ItemInst {
  uid: number;
  id: string;
  state: string;
  /** Seconds spent in the current station process. */
  timer: number;
  /**
   * Sim time when the item last came out of a heating station (pan, pot, oven, fryer); null if it
   * was never heated. Hot food goes cold STALE_AFTER seconds later, whatever is done to it after.
   */
  hotAt: number | null;
}

/**
 * 'move' needs no station: the robot moves an item from its mini fridge onto its tray.
 * 'goto' needs no station: free mode, the robot drives to `to`.
 */
export type Action = 'take' | 'put' | 'fill' | 'serve' | 'clear' | 'toggle' | 'move' | 'goto';

export interface Command {
  action: Action;
  station: string;
  /** take at fridge/pantry: which item id. */
  item?: string;
  /** put: item instance from the robot; take at a station: item instance in the station. */
  uid?: number;
  /** goto: floor point [x, z]; clamped to the free floor (pathing.ts). */
  to?: [number, number];
  /** serve: which guest. */
  guest?: number;
  /** UI text, filled in by World.options(). */
  label?: string;
}

export interface Tray {
  stack: ItemInst[];
  glass: ItemInst;
}

export interface Running {
  cmd: Command;
  phase: 'walk' | 'act';
  t: number;
  duration: number;
  from: [number, number];
  to: [number, number];
}

export interface RobotState {
  x: number;
  z: number;
  heading: number;
  tray: Tray | null;
  fridge: ItemInst[];
  queue: Command[];
  current: Running | null;
}

export interface OrderDish {
  recipe: string;
  /** Extra item ids the guest wants on this dish (sauces). */
  extras: string[];
}

export interface Order {
  dishes: OrderDish[];
  drink: string | null;
}

export interface Guest {
  id: number;
  order: Order;
  /** seating → eating: after being served, at a dining table (SEATS), if one is free. */
  phase: 'arriving' | 'waiting' | 'seating' | 'eating' | 'leaving';
  x: number;
  z: number;
  spot: number;
  patience: number;
  patienceMax: number;
  seat?: number;
  /** Index of the next waypoint on the way to or from a seat. */
  leg?: number;
  /** eating: seconds left. */
  eatLeft?: number;
}

export interface ServeResult {
  pay: number;
  tip: number;
  penalty: number;
  total: number;
  missing: string[];
  wrong: string[];
  stale: number;
}

/** Training mode: one chosen dish, no guests; serving at the delivery counter scores it. */
export interface Training {
  recipe: string;
  /** Set when the dish was served; the run ends then. */
  result?: ServeResult;
  /** Sim seconds from start to serve. */
  time?: number;
  /** Recipe parts that were not on the served tray. */
  missing?: string[];
}

export interface State {
  time: number;
  nextUid: number;
  robot: RobotState;
  stations: Record<string, ItemInst[]>;
  /** Which sauce set the dispensers give (the sauce switch flips it). */
  sauceSet: number;
  guests: Guest[];
  nextGuestId: number;
  spawnIn: number;
  score: number;
  stats: { served: number; lost: number; burnt: number; wasted: number; tips: number };
  /** No new guests after the shift time; the last guests can still be served. */
  shiftOver: boolean;
  ended: boolean;
  training: Training | null;
}

export type SimEvent =
  | { type: 'itemStateChanged'; station: string; item: ItemInst }
  | { type: 'orderPlaced'; guest: Guest }
  | { type: 'orderServed'; guest: Guest; result: ServeResult }
  | { type: 'guestLeft'; guest: Guest }
  | { type: 'commandDone'; cmd: Command }
  | { type: 'commandFailed'; cmd: Command; reason: string }
  | { type: 'shiftOver' }
  | { type: 'shiftEnded' }
  | { type: 'trainingDone'; result: ServeResult; time: number };

export type Emit = (e: SimEvent) => void;
