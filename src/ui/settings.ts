// Settings and best scores, kept in localStorage (PLAN M6). Every storage call is wrapped:
// blocked storage (private mode, policy) must never break the game, it only forgets.

import { MODES, type Mode } from '../sim/content';

export interface Settings {
  /** 0..1 */
  volume: number;
  /** Dishes per order; the choice opens once the last day was played (see modesOpen). */
  mode: Mode;
}
const DEFAULTS: Settings = { volume: 0.5, mode: 'easy' };

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...(JSON.parse(raw) as T) } : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage blocked: the value lives until the page closes
  }
}

/** Clamps what came from storage, so a hand-edited value cannot break the game. */
export function loadSettings(): Settings {
  const s = read<Settings>('kr.settings', DEFAULTS);
  return {
    volume: Math.min(1, Math.max(0, Number(s.volume) || 0)),
    mode: MODES.includes(s.mode) ? s.mode : 'easy',
  };
}
export const saveSettings = (s: Settings) => write('kr.settings', s);

/** Best score per day ("0" is the tutorial). */
export const loadBest = () => read<Record<string, number>>('kr.best', {});
/** Stores the score if it beats the day's best. Returns true for a new best. */
export function recordScore(day: number, score: number): boolean {
  const best = loadBest();
  if ((best[day] ?? -1) >= score) return false;
  write('kr.best', { ...best, [day]: score });
  return true;
}

/**
 * The mode choice opens once `lastDay` (the last day in the data) has a score.
 * Opening the page with ?difficulty opens it for good, without playing the days first.
 */
export function modesOpen(lastDay: number): boolean {
  if (new URLSearchParams(location.search).has('difficulty')) write('kr.modes', { open: true });
  return read('kr.modes', { open: false }).open || loadBest()[lastDay] !== undefined;
}

const MODE_TEXT: Record<Mode, string> = {
  easy: 'One dish per guest',
  medium: 'Bigger orders on later days',
  hard: 'Bigger orders from day 1',
};

/** Training: best time in seconds per recipe id, only for dishes served without mistakes. */
export const loadBestTimes = () => read<Record<string, number>>('kr.trainBest', {});
/** Stores the time if it beats the dish's best. Returns true for a new best. */
export function recordTime(recipe: string, seconds: number): boolean {
  const best = loadBestTimes();
  if ((best[recipe] ?? Infinity) <= seconds) return false;
  write('kr.trainBest', { ...best, [recipe]: seconds });
  return true;
}
/** m:ss */
export const clock = (seconds: number) => {
  const t = Math.round(seconds);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

/** The settings form; `onChange` gets the new settings after every change (already saved). */
export function settingsForm(
  s: Settings,
  onChange: (s: Settings) => void,
  showMode: boolean,
): HTMLElement {
  const el = document.createElement('div');
  el.className = 'settings';
  el.innerHTML = `
    <label class="volume">Sound <input type="range" name="volume" min="0" max="1" step="0.05" value="${s.volume}"></label>${
      showMode
        ? `<fieldset class="modes"><legend>Difficulty</legend>${MODES.map(
            (
              m,
            ) => `<label><input type="radio" name="mode" value="${m}"${m === s.mode ? ' checked' : ''}>
              <b>${m[0]!.toUpperCase() + m.slice(1)}</b><small>${MODE_TEXT[m]}</small></label>`,
          ).join('')}</fieldset>`
        : ''
    }`;
  el.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    const next = { ...s, [t.name]: t.type === 'range' ? Number(t.value) : t.value } as Settings;
    s = next;
    saveSettings(next);
    onChange(next);
  });
  // Keys typed in the form must not reach the game (P would pause, F would toggle free mode).
  el.addEventListener('keydown', (e) => e.stopPropagation());
  return el;
}
