import type { Content } from '../sim/content';
import { clock, loadBest, loadBestTimes, settingsForm, type Settings } from './settings';
import { tutorialDone } from './tutorial';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Main menu, shown when the address has no ?day: tutorial, the days played so far plus the next one
 * (each with its best score), training, and the settings. Picking a day loads ?day=N.
 */
export function showMenu(settings: Settings, apply: (s: Settings) => void, showMode: boolean) {
  const best = loadBest();
  const played = Object.keys(best)
    .map(Number)
    .filter((d) => d > 0);
  const last = Math.max(1, ...played.map((d) => d + 1));
  // The slip to play next is marked: the tutorial until it is done, then the newest day.
  const slip = (d: number, name: string, next: boolean) =>
    `<a class="slip${next ? ' next' : ''}" href="?day=${d}"><b>${name}</b><small>${
      best[d] !== undefined ? `best ${best[d]}` : 'new'
    }</small></a>`;
  const tut = tutorialDone();
  const el = document.createElement('div');
  el.id = 'summary';
  el.innerHTML = `<div class="card menu"><h1 class="logo">Grille-O-Matic</h1>
    <div class="rail">${tut ? '' : slip(0, 'Tutorial', true)}${Array.from(
      { length: last },
      (_, i) => slip(i + 1, `Day ${i + 1}`, tut && i + 1 === last),
    ).join('')}</div>
    <p class="extras">${tut ? '<a href="?day=0">Tutorial</a>' : ''}<a href="?training">Training<small>one dish, no guests</small></a></p></div>`;
  el.querySelector('.card')!.append(settingsForm(settings, apply, showMode));
  document.body.append(el);
}

/**
 * Training picker (?training): first a day, then a dish from that day's menu (?training=N).
 * A dish loads ?day=N&train=<recipe>.
 */
export function showTrainingMenu(content: Content, day: number | null) {
  const days = [...content.menu].sort((a, b) => a.day - b.day);
  const el = document.createElement('div');
  el.id = 'summary';
  const entry = days.find((d) => d.day === day);
  let body: string;
  if (!entry) {
    body = `<h2>Training</h2><p>Cook one dish with no guests and no clock. Pick a day:</p>
      <p class="days">${days.map((d) => `<a href="?training=${d.day}">Day ${d.day}</a>`).join('')}</p>
      <p><a href="./">Back</a></p>`;
  } else {
    const times = loadBestTimes();
    const dishes = entry.recipes
      .map((id) => content.recipes.find((r) => r.id === id))
      .filter((r) => r?.kind === 'dish');
    body = `<h2>Training · Day ${entry.day}</h2><p>Pick a dish:</p>
      <p class="days">${dishes
        .map(
          (r) =>
            `<a href="?day=${entry.day}&train=${r!.id}">${esc(r!.name)}${
              times[r!.id] !== undefined ? `<small>best ${clock(times[r!.id]!)}</small>` : ''
            }</a>`,
        )
        .join('')}</p>
      <p><a href="?training">Other day</a> <a href="./">Main menu</a></p>`;
  }
  el.innerHTML = `<div class="card menu">${body}</div>`;
  document.body.append(el);
}
