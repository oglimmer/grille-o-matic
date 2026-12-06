// Review page for the food shapes: http://localhost:5173/dev/food.html
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { FOOD_VISUALS, makeFood } from '../src/render/food';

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

const COLS = 6;
FOOD_VISUALS.forEach((v, i) => {
  const g = makeFood(v)!;
  g.position.set((i % COLS) * 0.4, 0, Math.floor(i / COLS) * 0.4);
  scene.add(g);
  const el = document.createElement('div');
  el.textContent = v;
  const l = new CSS2DObject(el);
  l.position.set(0, -0.02, 0.15);
  g.add(l);
});
const rows = Math.ceil(FOOD_VISUALS.length / COLS);
const cam = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.01, 50);
const centre = new THREE.Vector3(((COLS - 1) * 0.4) / 2, 0, ((rows - 1) * 0.4) / 2);
cam.position.copy(centre).add(new THREE.Vector3(0, 2.6, 2.2));
cam.lookAt(centre);
renderer.render(scene, cam);
labels.render(scene, cam);
