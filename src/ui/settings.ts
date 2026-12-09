// Settings and best scores, kept in localStorage (PLAN M6). Every storage call is wrapped:
// blocked storage (private mode, policy) must never break the game, it only forgets.

export type Quality = 'low' | 'medium' | 'high';
export interface Settings {
  /** 0..1 */
  volume: number;
  /** Free-camera turn and zoom speed, 0.5..2. */
  camSpeed: number;
  quality: Quality;
}
/** Pixel density cap and share of effect particles per preset. */
export const QUALITY: Record<Quality, { pixelRatio: number; fx: number }> = {
  low: { pixelRatio: 1, fx: 0.35 },
  medium: { pixelRatio: 1.5, fx: 0.7 },
  high: { pixelRatio: 2, fx: 1 },
};
const DEFAULTS: Settings = { volume: 0.5, camSpeed: 1, quality: 'high' };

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
    camSpeed: Math.min(2, Math.max(0.5, Number(s.camSpeed) || 1)),
    quality: s.quality in QUALITY ? s.quality : 'high',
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
export function settingsForm(s: Settings, onChange: (s: Settings) => void): HTMLElement {
  const el = document.createElement('div');
  el.className = 'settings';
  el.innerHTML = `
    <label>Volume <input type="range" name="volume" min="0" max="1" step="0.05" value="${s.volume}"></label>
    <label>Camera speed <input type="range" name="camSpeed" min="0.5" max="2" step="0.1" value="${s.camSpeed}"></label>
    <label>Quality <select name="quality">${(Object.keys(QUALITY) as Quality[])
      .map((q) => `<option${q === s.quality ? ' selected' : ''}>${q}</option>`)
      .join('')}</select></label>`;
  el.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    const next = { ...s, [t.name]: t.name === 'quality' ? t.value : Number(t.value) } as Settings;
    s = next;
    saveSettings(next);
    onChange(next);
  });
  // Keys typed in the form must not reach the game (P would pause, F would toggle free mode).
  el.addEventListener('keydown', (e) => e.stopPropagation());
  return el;
}
