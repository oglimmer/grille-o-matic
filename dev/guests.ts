// Review page for the guest models: http://localhost:5173/dev/guests.html
// One row per guest model, one column per animation clip; the camera looks from the kitchen (+Z front).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { loadModels } from '../src/render/models';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(devicePixelRatio);
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);
const labels = new CSS2DRenderer();
labels.setSize(innerWidth, innerHeight);
labels.domElement.style.cssText = 'position:absolute;top:0;pointer-events:none';
document.body.appendChild(labels.domElement);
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

const models = await loadModels();
const ids = [...models.keys()].filter((id) => id.startsWith('guest_'));
const mixers: THREE.AnimationMixer[] = [];
ids.forEach((id, row) => {
  const src = models.get(id)!;
  src.animations.forEach((clip, col) => {
    const m = cloneSkinned(src);
    m.scale.setScalar(1.6);
    m.rotation.y = -Math.PI / 2; // same turn as guestView.ts
    m.position.set(col * 1.2, 0, -row * 1.5);
    scene.add(m);
    const mixer = new THREE.AnimationMixer(m);
    mixer.clipAction(clip).play();
    mixers.push(mixer);
    const el = document.createElement('div');
    el.textContent = `${id} · ${clip.name}`;
    const l = new CSS2DObject(el);
    l.position.set(col * 1.2, -0.1, -row * 1.5 + 0.3);
    scene.add(l);
  });
});
const cam = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.05, 50);
cam.position.set(1.8, 2.2, 5);
cam.lookAt(1.8, 0.8, -(ids.length - 1) * 0.75);
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta();
  for (const m of mixers) m.update(dt);
  renderer.render(scene, cam);
  labels.render(scene, cam);
});
