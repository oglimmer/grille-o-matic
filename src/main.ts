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
import { createTutorial, tutorialDone } from './ui/tutorial';

const params = new URLSearchParams(location.search);
// ?day=N picks a day (0 = tutorial). Without it: the tutorial until it was finished once.
const asked = params.get('day');
const day = asked !== null ? Math.max(0, Math.floor(Number(asked)) || 0) : tutorialDone() ? 1 : 0;
const world = new World(loadContent(), day, Date.now() % 2 ** 31);

const view = createScene(document.body);
const models = await loadModels();
const stations = createStationViews(view.scene, world.db, models);
dressDining(view.scene, models);
const robot = createRobotView(view.scene, world.db, models);
const guests = createGuestViews(view.scene, models);
const fx = createFx(view.scene, world.db);
const audio = createAudio(world.db);
const cam = createCameraRig(view.camera, stations.occluders, view.renderer.domElement);
const panels = createPanels(world);
const radial = createRadial(world, (msg) => panels.toast(msg, 'bad'));

// Free mode: click the floor to drive there, move the camera with the mouse. F or the button toggles.
const toggleFree = () => {
  cam.setFree(!cam.free);
  panels.setFree(cam.free);
};
setupPicking(view.camera, view.renderer.domElement, stations.hitVolumes, radial.open, (x, z) => {
  if (!cam.free) return;
  const err = world.goto(x, z);
  if (err) panels.toast(`Can't drive (${err})`, 'bad');
});
document.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('[data-free]')) toggleFree();
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'f' || e.key === 'F') toggleFree();
  if (e.key !== 'Tab' || cam.free) return;
  e.preventDefault();
  cam.toggleOverview();
});

const tutorial = day === 0 ? createTutorial(stations.highlight) : null;
let started = false;
panels.intro(() => (started = true));
// Esc / P: pause. The overlay is a plain card; any of the two keys or a click on it resumes.
let paused = false;
const pauseCard = document.createElement('div');
pauseCard.id = 'summary';
pauseCard.innerHTML =
  '<div class="card"><h2>Paused</h2><p>Press Esc or P, or click, to go on</p></div>';
const togglePause = () => {
  if (!started || world.state.ended) return;
  paused = !paused;
  if (paused) document.body.append(pauseCard);
  else pauseCard.remove();
};
pauseCard.addEventListener('click', togglePause);
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') togglePause();
});

let last = performance.now();
view.renderer.setAnimationLoop((now) => {
  const dt = (now - last) / 1000;
  last = now;
  world.update(started && !paused ? dt : 0); // the day waits for the intro card and the pause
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
