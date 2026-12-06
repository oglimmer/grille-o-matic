// Review page: every seat taken by an eating guest. http://localhost:5173/dev/dining.html
import '../src/ui/style.css';
import * as THREE from 'three';
import { createGuestViews } from '../src/render/guestView';
import { loadModels } from '../src/render/models';
import { createScene, dressDining } from '../src/render/scene';
import { loadContent } from '../src/sim/content';
import { SEATS } from '../src/sim/guests';
import { World } from '../src/sim/world';

const view = createScene(document.body);
const models = await loadModels();
dressDining(view.scene, models);
const guests = createGuestViews(view.scene, models);
const world = new World(loadContent(), 1, 1);
world.state.guests = SEATS.map((st, i) => ({
  id: i + 1,
  order: { dishes: [], drink: null },
  phase: 'eating',
  x: st.x,
  z: st.z,
  spot: 0,
  patience: 1,
  patienceMax: 1,
  seat: i,
  eatLeft: 99,
}));
view.camera.position.set(-3.2, 3, 11);
view.camera.lookAt(-3.2, 0.6, 6.9);
const clock = new THREE.Clock();
view.renderer.setAnimationLoop(() => {
  guests.sync(world.state, clock.getDelta());
  view.render();
});
