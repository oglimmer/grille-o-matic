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

const params = new URLSearchParams(location.search);
const day = Math.max(1, Number(params.get('day')) || 1);
const world = new World(loadContent(), day, Date.now() % 2 ** 31);

const view = createScene(document.body);
const models = await loadModels();
const stations = createStationViews(view.scene, world.db, models);
dressDining(view.scene, models);
const robot = createRobotView(view.scene, world.db, models);
const guests = createGuestViews(view.scene);
const fx = createFx(view.scene, world.db);
const audio = createAudio(world.db);
const cam = createCameraRig(view.camera, stations.occluders);
const panels = createPanels(world);
const radial = createRadial(world, (msg) => panels.toast(msg, 'bad'));

setupPicking(view.camera, view.renderer.domElement, stations.hitVolumes, radial.open);
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab') return;
  e.preventDefault();
  cam.toggleOverview();
});

let last = performance.now();
view.renderer.setAnimationLoop((now) => {
  const dt = (now - last) / 1000;
  last = now;
  world.update(dt);
  for (const e of world.drainEvents()) {
    panels.onEvent(e);
    audio.onEvent(e);
  }
  stations.sync(world.state, dt);
  robot.sync(world.state, dt, world.lag);
  fx.sync(world.state, dt);
  audio.sync(world.state, dt);
  guests.sync(world.state);
  cam.update(world, dt, robot.root.position);
  panels.sync();
  view.render();
});
