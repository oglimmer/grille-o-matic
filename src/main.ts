import './ui/style.css';
import { createAudio } from './audio';
import { createCameraRig } from './render/cameraRig';
import { createFx } from './render/fx';
import { createGuestViews } from './render/guestView';
import { setupPicking } from './render/picking';
import { createRobotView } from './render/robotView';
import { createScene, dressDining } from './render/scene';
import { loadModels } from './render/models';
import { createStationViews } from './render/stationViews';
import { loadContent } from './sim/content';
import { World } from './sim/world';
import { createPanels } from './ui/panels';
import { createRadial } from './ui/radial';
import { createRecipeBook } from './ui/recipeBook';
import { showMenu } from './ui/menu';
import { loadSettings, QUALITY, settingsForm, type Settings } from './ui/settings';
import { createTutorial } from './ui/tutorial';

const params = new URLSearchParams(location.search);
// ?day=N picks a day (0 = tutorial). Without it: the main menu, over day 1 in the background.
const asked = params.get('day');
const day = asked !== null ? Math.max(0, Math.floor(Number(asked)) || 0) : 1;
const world = new World(loadContent(), day, Date.now() % 2 ** 31);

const view = createScene(document.body);
const loading = document.getElementById('loading');
const models = await loadModels((done, total) => {
  const bar = loading?.querySelector<HTMLElement>('.bar i');
  if (bar) bar.style.width = `${(done / total) * 100}%`;
});
const stations = createStationViews(view.scene, world.db, models);
dressDining(view.scene, models);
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
  cam.setSpeed(s.camSpeed);
  fx.setDensity(QUALITY[s.quality].fx);
  view.renderer.setPixelRatio(Math.min(devicePixelRatio, QUALITY[s.quality].pixelRatio));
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

const tutorial = day === 0 ? createTutorial(stations.highlight) : null;
let started = false;
let hideLabels: ReturnType<typeof setTimeout> | undefined;
if (asked === null) showMenu(settings, applySettings);
else
  panels.intro(() => {
    started = true;
    // The names show for the first 5 s of each day, then hide; L brings them back.
    hideLabels = setTimeout(() => document.body.classList.add('no-station-labels'), 5000);
  });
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
    pauseCard.querySelector('.card')!.append(settingsForm(settings, applySettings));
    document.body.append(pauseCard);
  } else pauseCard.remove();
};
pauseCard.addEventListener('click', (e) => e.target === pauseCard && togglePause());
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') togglePause();
});

loading?.classList.add('done');
setTimeout(() => loading?.remove(), 700);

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
  cam.update(world, dt, robot.root.position);
  panels.sync();
  if (started) tutorial?.sync(world.state);
  view.render();
});
