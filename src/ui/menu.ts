import { loadBest, settingsForm, type Settings } from './settings';
import { tutorialDone } from './tutorial';

/**
 * Main menu, shown when the address has no ?day: tutorial, the days played so far plus the next one
 * (each with its best score), and the settings. Picking a day loads ?day=N.
 */
export function showMenu(settings: Settings, apply: (s: Settings) => void) {
  const best = loadBest();
  const played = Object.keys(best)
    .map(Number)
    .filter((d) => d > 0);
  const last = Math.max(1, ...played.map((d) => d + 1));
  const day = (d: number, name: string) =>
    `<a href="?day=${d}">${name}${best[d] !== undefined ? `<small>best ${best[d]}</small>` : ''}</a>`;
  const el = document.createElement('div');
  el.id = 'summary';
  el.innerHTML = `<div class="card menu"><h1>Grille-O-Matic</h1>
    <p class="days">${tutorialDone() ? '' : day(0, 'Tutorial')}${Array.from(
      { length: last },
      (_, i) => day(i + 1, `Day ${i + 1}`),
    ).join('')}${tutorialDone() ? day(0, 'Tutorial') : ''}</p><h3>Settings</h3></div>`;
  el.querySelector('.card')!.append(settingsForm(settings, apply));
  document.body.append(el);
}
