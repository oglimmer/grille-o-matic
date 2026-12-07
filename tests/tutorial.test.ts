import { describe, expect, it } from 'vitest';
import { loadContent } from '../src/sim/content';
import { World } from '../src/sim/world';
import { currentStep, STEPS } from '../src/ui/tutorial';

// Plays the tutorial through the real command API, step by step, the way the guide box says.
describe('tutorial (day 0)', () => {
  const run = (w: World, sec: number) => {
    for (let t = 0; t < sec; t += 1 / 30) w.update(1 / 30);
  };
  const until = (w: World, ok: () => boolean) => {
    for (let i = 0; i < 30 * 30 && !ok(); i++) w.update(1 / 30);
    expect(ok()).toBe(true);
  };
  const idle = (w: World) => () => !w.state.robot.current && !w.state.robot.queue.length;
  const doCmd = (w: World, station: string, pick: (label: string) => boolean) => {
    const opt = w.options(station).find((o) => pick(o.label ?? ''));
    expect(
      opt,
      `${station}: ${w
        .options(station)
        .map((o) => o.label)
        .join(' | ')}`,
    ).toBeTruthy();
    expect(w.enqueue(opt!)).toBeNull();
    until(w, idle(w));
  };

  it('one patient guest orders a hotdog, and the steps lead to serving it', () => {
    const w = new World(loadContent(), 0, 1);
    run(w, 8);
    expect(w.state.guests).toHaveLength(1);
    expect(w.state.guests[0]!.order).toEqual({
      dishes: [{ recipe: 'hotdog', extras: [] }],
      drink: null,
    });
    const seen: string[] = [];
    const note = () => seen.push(currentStep(w.state)?.text ?? 'done');

    note();
    doCmd(w, 'tray_dispenser', (l) => /tray/i.test(l));
    note();
    doCmd(w, 'fridge', (l) => l === 'Take Frankfurter');
    note();
    doCmd(w, 'cutting_table', (l) => /^put frankfurter/i.test(l));
    note();
    doCmd(w, 'cutting_table', (l) => /^take frankfurter/i.test(l));
    note();
    doCmd(w, 'pot_1', (l) => /frankfurter/i.test(l));
    note();
    doCmd(w, 'pantry', (l) => l === 'Take Brötchen');
    note();
    doCmd(w, 'cutting_table', (l) => /^put brötchen/i.test(l));
    doCmd(w, 'cutting_table', (l) => /^take brötchen/i.test(l));
    note();
    until(w, () => w.state.stations.pot_1!.some((i) => i.state === 'boiled'));
    doCmd(w, 'pot_1', (l) => /frankfurter/i.test(l));
    note();
    doCmd(w, 'sauce_3', (l) => l === 'Add Senf');
    note();
    doCmd(w, 'delivery_counter', (l) => /guest #1/i.test(l));
    note();

    expect(seen).toEqual([...STEPS.map((s) => s.text), 'done']);
    expect(w.state.stats.served).toBe(1);
  });
});
