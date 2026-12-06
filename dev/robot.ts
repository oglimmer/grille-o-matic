// Review page for the robot arms: http://localhost:5173/dev/robot.html
// ?st=<station id>&a=<take|put|fill|serve|clear>: the robot stands there and repeats that action.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadModels } from '../src/render/models';
import { createFx } from '../src/render/fx';
import { createRobotView } from '../src/render/robotView';
import { createStationViews } from '../src/render/stationViews';
import { loadContent } from '../src/sim/content';
import { newItem } from '../src/sim/items';
import type { Action } from '../src/sim/state';
import { World } from '../src/sim/world';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(devicePixelRatio);
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xcccccc);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(
  new RoomEnvironment(),
  0.04,
).texture;
scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 0.7));
const sun = new THREE.DirectionalLight(0xffffff, 1.4);
sun.position.set(2, 5, 3);
scene.add(sun);

const world = new World(loadContent(), 1, 1);
const models = await loadModels();

const robot = createRobotView(scene, world.db, models);
const q = new URLSearchParams(location.search);
const st = world.db.content.stations.find((x) => x.id === (q.get('st') ?? 'cutting_table'))!;
const action = (q.get('a') ?? st.actions[0]) as Action;
const db = world.db;
const items = db.content.items;
const def =
  items.find((d) => d.source === st.id) ??
  items.find((d) => Object.values(d.states).some((x) => x.process?.[st.type])) ??
  items[0]!;
// Only this station, so its neighbours do not block the view.
const stations = createStationViews(
  scene,
  { ...db, content: { ...db.content, stations: [st] } },
  models,
);
const fx = createFx(scene, db);
const r = world.state.robot;
r.x = st.standSpot[0];
r.z = st.standSpot[1];
r.heading = Math.atan2(st.interactPoint[0] - r.x, st.interactPoint[2] - r.z);

const it = newItem(world.state, def);
it.state = q.get('state') ?? it.state; // ?state=burnt: test the smoke
r.tray = { stack: [], glass: newItem(world.state, db.item.get('glass')!) };
if (action === 'put') r.tray.stack.push(it);
else if (action === 'take' && def.source !== st.id) (world.state.stations[st.id] ??= []).push(it);
const cmd = {
  station: st.id,
  action,
  uid: it.uid,
  item: def.source === st.id ? def.id : undefined,
};

const cam = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.05, 50);
const side = new THREE.Vector3(Math.cos(r.heading), 0, -Math.sin(r.heading)); // robot's right
const fwd = new THREE.Vector3(Math.sin(r.heading), 0, Math.cos(r.heading));
// Behind, above and to the side, so neighbour stations do not block the view.
cam.position
  .set(r.x, 2.3, r.z)
  .addScaledVector(fwd, -1.3)
  .addScaledVector(side, Number(q.get('side') ?? 1.2));
cam.lookAt(r.x + (st.interactPoint[0] - r.x) / 2, 0.8, r.z + (st.interactPoint[2] - r.z) / 2);

const DUR = st.attended && action === 'put' ? 3 : 0.6;
let t = 0;
let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = (now - last) / 1000 / (Number(q.get('slow')) || 1); // ?slow=5: slow motion
  last = now;
  t = (t + dt) % (DUR + 0.6);
  // shortcut: a fake command object with only the fields robotView reads.
  r.current = (t < DUR
    ? { cmd, phase: 'act', t, duration: DUR }
    : null) as unknown as typeof r.current;
  robot.sync(world.state, dt);
  stations.sync(world.state, dt);
  fx.sync(world.state, dt);
  renderer.render(scene, cam);
});
