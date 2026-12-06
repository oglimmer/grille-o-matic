import type { ItemInst, State } from '../sim/state';

// Tutorial (day 0, PLAN M6): one step at a time, each ticked off by looking at the game state,
// so the player can do things in any order. The station of the current step glows.

export const TUTORIAL_KEY = 'kr.tutorialDone';

export function tutorialDone(): boolean {
  try {
    return localStorage.getItem(TUTORIAL_KEY) === '1';
  } catch {
    return false; // storage blocked: show the tutorial again, nothing breaks
  }
}

export interface Step {
  text: string;
  station?: string;
  done: (s: State) => boolean;
}

const robotItems = (s: State): ItemInst[] => [...s.robot.fridge, ...(s.robot.tray?.stack ?? [])];
const onTray = (s: State, id: string, state?: string) =>
  (s.robot.tray?.stack ?? []).some((i) => i.id === id && (!state || i.state === state));
const pattyOk = (i: ItemInst) => i.id === 'patty' && i.state !== 'burnt';
const pans = (s: State) => [...(s.stations.pan_1 ?? []), ...(s.stations.pan_2 ?? [])];
const served = (s: State) => s.stats.served > 0;

export const STEPS: Step[] = [
  {
    text: 'Click the <b>Tray dispenser</b> and take a tray.',
    station: 'tray_dispenser',
    done: (s) => !!s.robot.tray || served(s),
  },
  {
    text: 'Click the <b>Fridge</b> and take a patty.',
    station: 'fridge',
    done: (s) => robotItems(s).some(pattyOk) || pans(s).some(pattyOk) || served(s),
  },
  {
    text: 'Click <b>Pan 1</b> and put the patty in. It starts to cook.',
    station: 'pan_1',
    done: (s) => pans(s).some(pattyOk) || onTray(s, 'patty', 'cooked') || served(s),
  },
  {
    text: 'While it cooks: click the <b>Pantry</b> and take a bun.',
    station: 'pantry',
    done: (s) => robotItems(s).some((i) => i.id === 'bun') || served(s),
  },
  {
    text: "The bun is in the robot's mini fridge. Click it in the <b>Mini fridge</b> line (bottom left) to put it on the tray.",
    done: (s) => onTray(s, 'bun') || served(s),
  },
  {
    text: 'When the ring over the pan is full, click <b>Pan 1</b> and take the patty. Be quick: it burns!',
    station: 'pan_1',
    done: (s) => onTray(s, 'patty', 'cooked') || served(s),
  },
  {
    text: 'The guest wants ketchup: click <b>Sauce ketchup</b>.',
    station: 'sauce_ketchup',
    done: (s) => onTray(s, 'ketchup') || served(s),
  },
  {
    text: 'Click the <b>Delivery counter</b> and serve guest #1.',
    station: 'delivery_counter',
    done: served,
  },
];

const BURNT: Step = {
  text: 'The patty burnt. Click the <b>Trash</b> and throw it away, then get a new one from the Fridge.',
  station: 'trash',
  done: () => false,
};

/** The step to show now: a burnt patty first, else the first step not done; null when all are done. */
export function currentStep(s: State): Step | null {
  const burnt = [...robotItems(s), ...pans(s)].some((i) => i.id === 'patty' && i.state === 'burnt');
  if (burnt && !served(s)) return BURNT;
  return STEPS.find((st) => !st.done(s)) ?? null;
}

/** The guide box. Calls `highlight` with the station to glow; shows the end card when done. */
export function createTutorial(highlight: (stationId: string | null) => void) {
  const box = document.createElement('div');
  box.id = 'tutorial';
  document.body.append(box);
  let shown = '';
  let finished = false;
  return {
    sync(s: State) {
      if (finished) return;
      const step = currentStep(s);
      if (!step) {
        finished = true;
        box.remove();
        highlight(null);
        try {
          localStorage.setItem(TUTORIAL_KEY, '1');
        } catch {
          // storage blocked: the tutorial shows again next time, that is all
        }
        const el = document.createElement('div');
        el.id = 'summary';
        el.innerHTML = `<div class="card"><h2>Well done!</h2>
          <p>You cooked your first burger.</p><p><a href="?day=1">Start day 1</a></p></div>`;
        document.body.append(el);
        return;
      }
      const n = STEPS.indexOf(step);
      const html = `<small>${n >= 0 ? `Step ${n + 1} of ${STEPS.length}` : 'Oops'}</small>${step.text}`;
      if (html !== shown) {
        box.innerHTML = shown = html;
        highlight(step.station ?? null);
      }
    },
  };
}
