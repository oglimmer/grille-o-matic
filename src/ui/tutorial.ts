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
const at = (s: State, station: string, id: string, state?: string) =>
  (s.stations[station] ?? []).some((i) => i.id === id && (!state || i.state === state));
const sausageOk = (i: ItemInst) => i.id === 'frankfurter' && i.state !== 'burnt';
const pots = (s: State) => [...(s.stations.pot_1 ?? []), ...(s.stations.pot_2 ?? [])];
const inPot = (s: State) => pots(s).some(sausageOk);
const served = (s: State) => s.stats.served > 0;
/** The sausage is past this point: cut, boiling or boiled. */
const sausageCut = (s: State) =>
  [...robotItems(s), ...pots(s)].some((i) => sausageOk(i) && i.state !== 'raw') || served(s);

export const STEPS: Step[] = [
  {
    text: 'Click the <b>Tray dispenser</b> and take a tray.',
    station: 'tray_dispenser',
    done: (s) => !!s.robot.tray || served(s),
  },
  {
    text: 'Click the <b>Fridge</b> and take a Frankfurter.',
    station: 'fridge',
    done: (s) =>
      robotItems(s).some(sausageOk) || at(s, 'cutting_table', 'frankfurter') || sausageCut(s),
  },
  {
    text: 'Click the <b>Cutting table</b> and put the Frankfurter on it. The robot cuts it.',
    station: 'cutting_table',
    done: (s) => at(s, 'cutting_table', 'frankfurter', 'cut') || sausageCut(s),
  },
  {
    text: 'Click the <b>Cutting table</b> and take the Frankfurter onto the tray.',
    station: 'cutting_table',
    done: sausageCut,
  },
  {
    text: 'Click <b>Pot 1</b> and put the Frankfurter in. It starts to boil.',
    station: 'pot_1',
    done: (s) => inPot(s) || onTray(s, 'frankfurter', 'boiled') || served(s),
  },
  {
    text: 'While it boils: click the <b>Pantry</b> and take a Brötchen.',
    station: 'pantry',
    done: (s) =>
      robotItems(s).some((i) => i.id === 'broetchen') ||
      at(s, 'cutting_table', 'broetchen') ||
      served(s),
  },
  {
    text: 'Click the <b>Cutting table</b>: put the Brötchen on it, then take it onto the tray.',
    station: 'cutting_table',
    done: (s) => onTray(s, 'broetchen', 'cut') || served(s),
  },
  {
    text: 'When the ring over the pot is full, click <b>Pot 1</b> and take the Frankfurter. Be quick: it burns!',
    station: 'pot_1',
    done: (s) => onTray(s, 'frankfurter', 'boiled') || served(s),
  },
  {
    text: 'A hotdog needs Senf: click the <b>Senf</b> dispenser.',
    station: 'sauce_3',
    done: (s) => onTray(s, 'senf') || served(s),
  },
  {
    text: 'Click the <b>Delivery counter</b> and serve guest #1.',
    station: 'delivery_counter',
    done: served,
  },
];

const BURNT: Step = {
  text: 'The Frankfurter burnt. Click the <b>Trash</b> and throw it away, then get a new one from the Fridge.',
  station: 'trash',
  done: () => false,
};

/** The step to show now: a burnt sausage first, else the first step not done; null when all are done. */
export function currentStep(s: State): Step | null {
  const burnt = [...robotItems(s), ...pots(s)].some(
    (i) => i.id === 'frankfurter' && i.state === 'burnt',
  );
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
          <p>You cooked your first hotdog.</p><p><a href="?day=1">Start day 1</a></p></div>`;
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
