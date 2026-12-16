import './ui/style.css';
import { createAudio } from './audio';
import { createCameraRig } from './render/cameraRig';
import { createFx } from './render/fx';
import { createGuestViews } from './render/guestView';
import { setupPicking } from './render/picking';
import { createRobotView } from './render/robotView';
import { createScene, dressDining } from './render/scene';
import { createSurroundings } from './render/surroundings';
import { dressKitchen } from './render/decor';
import { loadModels } from './render/models';
import { createStationViews } from './render/stationViews';
import { loadContent } from './sim/content';
import { World } from './sim/world';
import { createPanels } from './ui/panels';
import { createRadial } from './ui/radial';
import { createRecipeBook } from './ui/recipeBook';
import { showMenu, showTrainingMenu } from './ui/menu';
import { loadSettings, modesOpen, settingsForm, type Settings } from './ui/settings';
import { createTutorial } from './ui/tutorial';

const content = loadContent();
const lastDay = Math.max(...content.difficulty.map((d) => d.day));

// Where the address points. ?day=N plays a day (0 = tutorial); no ?day: the main menu over day 1.
// ?training[=N] is the training picker; ?day=N&train=<recipe> runs training with that dish.
type Route =
  | { kind: 'menu' }
  | { kind: 'pick'; day: number | null }
  | { kind: 'play'; day: number; training?: string };
function parseRoute(search: string): Route {
  const params = new URLSearchParams(search);
  const picking = params.get('training');
  if (picking !== null) return { kind: 'pick', day: picking ? Number(picking) : null };
  const asked = params.get('day');
  const want = params.get('train');
  const training = content.recipes.find((r) => r.id === want && r.kind === 'dish')?.id;
  if (asked === null && !training) return { kind: 'menu' };
  const day = Math.max(training ? 1 : 0, Math.floor(Number(asked ?? 1)) || 0);
  return { kind: 'play', day, training };
}

const world = new World(content, 1, Date.now() % 2 ** 31);

const view = createScene(document.body);
const loading = document.getElementById('loading');
const models = await loadModels((done, total) => {
  const bar = loading?.querySelector<HTMLElement>('.bar i');
  if (bar) bar.style.width = `${(done / total) * 100}%`;
});
const stations = createStationViews(view.scene, world.db, models);
dressDining(view.scene, models);
const town = createSurroundings(view.scene);
const decor = dressKitchen(view.scene, models);
const robot = createRobotView(view.scene, world.db, models);
const guests = createGuestViews(view.scene, models);
const fx = createFx(view.scene, world.db);
const audio = createAudio(world.db);
const cam = createCameraRig(view.camera, stations.occluders, view.renderer.domElement);
const panels = createPanels(world);
const radial = createRadial(world, (msg) => panels.toast(msg, 'bad'));

let settings = loadSettings();
const applySettings = (s: Settings) => {
  settings = s;
  audio.setVolume(s.volume);
};
applySettings(settings);

// Free mode: click the floor to drive there, move the camera with the mouse. F or the button toggles.
const toggleFree = () => {
  cam.setFree(!cam.free);
  panels.setFree(cam.free);
};
setupPicking(
  view.camera,
  view.renderer.domElement,
  stations.pickTiers,
  radial.open,
  (x, z) => {
    if (!cam.free) return;
    const err = world.goto(x, z);
    if (err) panels.toast(`Can't drive (${err})`, 'bad');
  },
  stations.hover,
);
document.addEventListener('click', (e) => {
  const key = (e.target as HTMLElement).closest<HTMLElement>('[data-key]')?.dataset.key;
  if (key) dispatchEvent(new KeyboardEvent('keydown', { key }));
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'f' || e.key === 'F') toggleFree();
  // L: hide / show the station names (the tutorial's glowing name stays).
  if (e.key === 'l' || e.key === 'L') {
    clearTimeout(hideLabels); // the player chose: the auto-hide must not undo it
    document.body.classList.toggle('no-station-labels');
  }
  if (cam.free) return;
  // Q / E: swivel the follow view to look left / right, so the side walls face the camera.
  if (e.key === 'q' || e.key === 'Q') cam.swivel(1);
  if (e.key === 'e' || e.key === 'E') cam.swivel(-1);
  if (e.key !== 'Tab') return;
  e.preventDefault();
  cam.toggleOverview();
});

let tutorial: ReturnType<typeof createTutorial> | null = null;
let started = false;
let hideLabels: ReturnType<typeof setTimeout> | undefined;
// R: the recipe book. Made before the pause key, so Esc closes the book first.
const book = createRecipeBook(world);
// Esc / P: pause. The overlay is a plain card; any of the two keys or a click on it resumes.
let paused = false;
const pauseCard = document.createElement('div');
pauseCard.id = 'summary';
pauseCard.innerHTML =
  '<div class="card"><h2>Paused</h2><p>Press Esc or P, or click outside this box, to go on</p><p><a href="./">Main menu</a></p></div>';
const togglePause = () => {
  if (!started || world.state.ended) return;
  paused = !paused;
  if (paused) {
    pauseCard.querySelector('.settings')?.remove();
    pauseCard.querySelector('.card')!.append(settingsForm(settings, applySettings, false));
    document.body.append(pauseCard);
  } else pauseCard.remove();
};
pauseCard.addEventListener('click', (e) => e.target === pauseCard && togglePause());
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') togglePause();
});

/**
 * Show a route without reloading the page (the models stay loaded): clear the overlays,
 * reset the world in place, then show the menu, the picker or the intro card.
 */
function show(r: Route) {
  for (const el of document.querySelectorAll('#summary')) el.remove();
  paused = false;
  book.close();
  radial.close();
  tutorial?.dispose();
  tutorial = null;
  started = false;
  clearTimeout(hideLabels);
  document.body.classList.remove('no-station-labels');
  const play = r.kind === 'play';
  world.mode = modesOpen(lastDay) ? settings.mode : 'easy';
  world.reset(play ? r.day : 1, Date.now() % 2 ** 31, play ? r.training : undefined);
  if (r.kind === 'menu') showMenu(settings, applySettings, modesOpen(lastDay));
  else if (r.kind === 'pick') showTrainingMenu(content, r.day);
  else {
    if (r.day === 0) tutorial = createTutorial(stations.highlight);
    panels.intro(() => {
      started = true;
      // The names show for the first 5 s of each day, then hide; L brings them back.
      hideLabels = setTimeout(() => document.body.classList.add('no-station-labels'), 5000);
    });
  }
}
// In-game links (menus, result cards) change the address and the screen, but never reload.
document.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest('a[href]');
  const href = a?.getAttribute('href');
  if (!href || !(href.startsWith('?') || href === './')) return;
  e.preventDefault();
  const search = href === './' ? '' : href;
  history.pushState(null, '', search || location.pathname);
  show(parseRoute(search));
});
addEventListener('popstate', () => show(parseRoute(location.search)));
show(parseRoute(location.search));

// The splash stays until a key or tap; it swallows that input so it doesn't also hit the menu behind it.
loading?.classList.add('ready');
const leaveSplash = (e: Event) => {
  e.preventDefault();
  e.stopImmediatePropagation();
  removeEventListener('keydown', leaveSplash, true);
  removeEventListener('pointerdown', leaveSplash, true);
  loading?.classList.add('done');
  setTimeout(() => loading?.remove(), 700);
};
addEventListener('keydown', leaveSplash, true);
addEventListener('pointerdown', leaveSplash, true);

let last = performance.now();
view.renderer.setAnimationLoop((now) => {
  const dt = (now - last) / 1000;
  last = now;
  world.update(started && !paused && !book.isOpen() ? dt : 0); // waits for intro, pause, book
  for (const e of world.drainEvents()) {
    panels.onEvent(e);
    audio.onEvent(e);
  }
  stations.sync(world.state, dt);
  robot.sync(world.state, dt, world.lag);
  fx.sync(world.state, dt);
  audio.sync(world.state, dt);
  guests.sync(world.state, dt);
  town.sync(dt);
  decor.sync(world.state.time / world.day.difficulty.shiftSeconds);
  cam.update(world, dt, robot.root.position);
  panels.sync();
  if (started) tutorial?.sync(world.state);
  view.render();
});
