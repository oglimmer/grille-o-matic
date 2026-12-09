import type { Db } from './items';
import { itemLabel, newItem, sauceAt } from './items';
import { SAUCE_SETS } from './content';
import { afterServe } from './guests';
import { missingParts, scoreTray } from './orders';
import { clampToFloor, pathLength } from './pathing';
import type { Command, Emit, ItemInst, State } from './state';

export const ROBOT_SPEED = 2.5; // m/s
export const ACT_TIME = 0.6; // s per action
/** Station types that heat food: what comes out of them is hot and can go cold. */
export const HEATING = new Set(['pan', 'pot', 'oven', 'fryer']);

const noop: Emit = () => {};

/** Where the robot keeps this item: mini fridge or tray stack. */
export function holderOf(s: State, uid: number | undefined): ItemInst[] | null {
  const r = s.robot;
  if (r.fridge.some((i) => i.uid === uid)) return r.fridge;
  if (r.tray?.stack.some((i) => i.uid === uid)) return r.tray.stack;
  return null;
}

/**
 * Do one command instantly on the state. Returns an error text, or null on success.
 * The same function checks commands (on a clone) and runs them (on the real state).
 */
export function applyAction(s: State, db: Db, cmd: Command, emit: Emit): string | null {
  if (cmd.action === 'goto') return cmd.to ? null : 'no target';
  if (cmd.action === 'move') {
    const r = s.robot;
    const i = r.fridge.findIndex((x) => x.uid === cmd.uid);
    const it = r.fridge[i];
    if (!it) return 'not in the mini fridge';
    if (!r.tray) return 'needs a tray';
    r.fridge.splice(i, 1);
    r.tray.stack.push(it);
    return null;
  }
  const st = db.station.get(cmd.station);
  if (!st) return 'unknown station';
  if (!st.actions.includes(cmd.action)) return `can't ${cmd.action} here`;
  const r = s.robot;
  const slots = (s.stations[st.id] ??= []);

  switch (cmd.action) {
    case 'take': {
      if (st.type === 'tray_dispenser') {
        if (r.tray) return 'already has a tray';
        const glass = db.item.get('glass');
        if (!glass) return 'no glasses';
        r.tray = { stack: [], glass: newItem(s, glass) };
        return null;
      }
      if (st.type === 'fridge' || st.type === 'pantry') {
        const def = db.item.get(cmd.item ?? '');
        if (!def || def.source !== st.id) return 'not stocked here';
        if (r.fridge.length >= db.content.robot.miniFridgeSize) return 'mini fridge is full';
        r.fridge.push(newItem(s, def));
        return null;
      }
      if (!r.tray) return 'needs a tray';
      if (st.type === 'sauce') {
        const def = sauceAt(s, db, st.id);
        if (!def) return 'empty';
        r.tray.stack.push(newItem(s, def));
        return null;
      }
      const i = slots.findIndex((x) => x.uid === cmd.uid);
      const it = slots[i];
      if (!it) return 'nothing to take';
      slots.splice(i, 1);
      if (HEATING.has(st.type)) it.hotAt = s.time;
      r.tray.stack.push(it);
      return null;
    }
    case 'put': {
      const holder = holderOf(s, cmd.uid);
      const it = holder?.find((i) => i.uid === cmd.uid);
      if (!holder || !it) return 'not carrying that';
      if (st.type === 'trash') {
        holder.splice(holder.indexOf(it), 1);
        s.stats.wasted++;
        return null;
      }
      const p = db.item.get(it.id)?.states[it.state]?.process?.[st.type];
      if (!p) return `${itemLabel(db, it)} can't go in here`;
      if (slots.length >= st.capacity) return 'station is full';
      holder.splice(holder.indexOf(it), 1);
      it.timer = 0;
      slots.push(it);
      if (st.attended) {
        // The robot already did the work during the action time (see actDuration).
        it.state = p.to;
        emit({ type: 'itemStateChanged', station: st.id, item: it });
      }
      return null;
    }
    case 'fill': {
      if (!r.tray) return 'needs a tray';
      if (r.tray.glass.state !== 'empty') return 'glass is already full';
      if (!st.variant) return 'machine is empty';
      r.tray.glass.state = st.variant;
      return null;
    }
    case 'serve': {
      if (!r.tray) return 'needs a tray';
      if (s.training) {
        if (s.training.result) return 'already served';
        const order = { dishes: [{ recipe: s.training.recipe, extras: [] }], drink: null };
        const result = scoreTray(db, order, r.tray, s.time, 0);
        s.score += result.total;
        s.stats.served++;
        s.training.result = result;
        s.training.time = s.time;
        s.training.missing = missingParts(db, s.training.recipe, r.tray);
        s.ended = true;
        r.tray = null;
        emit({ type: 'trainingDone', result, time: s.time });
        return null;
      }
      const g = s.guests.find((x) => x.id === cmd.guest && x.phase === 'waiting');
      if (!g) return 'that guest is not waiting';
      const result = scoreTray(db, g.order, r.tray, s.time, g.patience / g.patienceMax);
      s.score += result.total;
      s.stats.served++;
      s.stats.tips += result.tip;
      afterServe(s, g);
      r.tray = null;
      emit({ type: 'orderServed', guest: g, result });
      return null;
    }
    case 'toggle':
      s.sauceSet = (s.sauceSet + 1) % SAUCE_SETS;
      return null;
    case 'clear': {
      if (!r.tray) return 'needs a tray';
      s.stats.wasted += r.tray.stack.length + (r.tray.glass.state === 'empty' ? 0 : 1);
      r.tray.stack = [];
      r.tray.glass.state = 'empty';
      return null;
    }
  }
}

/** How long the robot works at the station. Attended stations (wash, cut) add the process time. */
function actDuration(s: State, db: Db, cmd: Command): number {
  if (cmd.action === 'goto') return 0;
  const st = db.station.get(cmd.station);
  if (cmd.action !== 'put' || !st?.attended) return ACT_TIME;
  const it = holderOf(s, cmd.uid)?.find((i) => i.uid === cmd.uid);
  const p = it && db.item.get(it.id)?.states[it.state]?.process?.[st.type];
  return ACT_TIME + (p?.time ?? 0);
}

export function stepRobot(s: State, db: Db, dt: number, emit: Emit) {
  const r = s.robot;
  if (!r.current) {
    const cmd = r.queue.shift();
    if (!cmd) return;
    const st = db.station.get(cmd.station);
    const from: [number, number] = [r.x, r.z];
    // No station: 'move' works where it stands, 'goto' drives to its floor point.
    const to: [number, number] = st
      ? [st.standSpot[0], st.standSpot[1]]
      : cmd.to
        ? clampToFloor(cmd.to[0], cmd.to[1])
        : from;
    r.current = {
      cmd,
      phase: 'walk',
      t: 0,
      duration: pathLength(from, to) / ROBOT_SPEED,
      from,
      to,
    };
  }
  const c = r.current;
  c.t += dt;

  if (c.phase === 'walk') {
    const k = c.duration > 0 ? Math.min(1, c.t / c.duration) : 1;
    const [fx, fz] = c.from;
    const [tx, tz] = c.to;
    r.x = fx + (tx - fx) * k;
    r.z = fz + (tz - fz) * k;
    if (c.duration > 0) r.heading = Math.atan2(tx - fx, tz - fz);
    if (k < 1) return;
    const st = db.station.get(c.cmd.station);
    if (st) r.heading = Math.atan2(st.interactPoint[0] - r.x, st.interactPoint[2] - r.z);
    // Check on a copy first, so the robot does not work for nothing.
    const err = applyAction(structuredClone(s), db, c.cmd, noop);
    if (err) {
      emit({ type: 'commandFailed', cmd: c.cmd, reason: err });
      r.current = null;
      return;
    }
    c.phase = 'act';
    c.t = 0;
    c.duration = actDuration(s, db, c.cmd);
    return;
  }

  if (c.t < c.duration) return;
  const err = applyAction(s, db, c.cmd, emit);
  emit(
    err ? { type: 'commandFailed', cmd: c.cmd, reason: err } : { type: 'commandDone', cmd: c.cmd },
  );
  r.current = null;
}
