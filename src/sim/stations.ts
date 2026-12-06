import type { Db } from './items';
import type { Emit, ItemInst, State } from './state';

/** Run the process timers of every item in an unattended station. Attended stations are run by the robot. */
export function stepStations(s: State, db: Db, dt: number, emit: Emit) {
  for (const st of db.content.stations) {
    if (st.attended) continue;
    for (const it of s.stations[st.id] ?? []) {
      const p = db.item.get(it.id)?.states[it.state]?.process?.[st.type];
      if (!p) continue;
      it.timer += dt;
      if (it.timer < p.time) continue;
      it.state = p.to;
      it.timer = 0;
      if (p.to === 'burnt') s.stats.burnt++;
      emit({ type: 'itemStateChanged', station: st.id, item: it });
    }
  }
}

/** Progress 0..1 of the item's current process in this station, and whether that process burns it. */
export function progressOf(db: Db, stationId: string, it: ItemInst) {
  const st = db.station.get(stationId);
  const p = st && db.item.get(it.id)?.states[it.state]?.process?.[st.type];
  if (!p) return null;
  return { k: Math.min(1, it.timer / p.time), burning: p.to === 'burnt' };
}
