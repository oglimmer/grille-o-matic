import * as THREE from 'three';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import diningFloor from '../../assets/textures/dining_floor.webp?url';
import kitchenFloor from '../../assets/textures/kitchen_floor.webp?url';
import kitchenWall from '../../assets/textures/kitchen_wall.webp?url';
import { TABLES } from '../sim/guests';
import { cloneModel, type Models } from './models';

/** Renderer, camera, lights and the room: kitchen floor (12 m x 8 m), walls, front counter, dining floor. */
export function createScene(container: HTMLElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  const labels = new CSS2DRenderer();
  labels.domElement.className = 'label-layer';
  container.appendChild(labels.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1d1f24);
  // Metal (Tripo PBR) is black without something to reflect.
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(
    new RoomEnvironment(),
    0.04,
  ).texture;
  scene.environmentIntensity = 0.8;
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 0.7));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(4, 10, 6);
  scene.add(sun);

  // Textures from pipeline/prompts/tex/*.yaml; `metres` = how much floor/wall one texture covers.
  const tex = (url: string, metres: number, w: number, h: number) => {
    const t = new THREE.TextureLoader().load(url);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(w / metres, h / metres);
    t.anisotropy = 8;
    return t;
  };
  const box = (
    w: number,
    h: number,
    d: number,
    mat: THREE.MeshStandardMaterialParameters,
    x: number,
    y: number,
    z: number,
  ) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial(mat));
    m.position.set(x, y, z);
    scene.add(m);
    return m;
  };
  const floor = (w: number, d: number, map: THREE.Texture, x: number, z: number) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({ map, roughness: 0.6 }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0, z);
    scene.add(m);
  };
  floor(12, 8, tex(kitchenFloor, 2.4, 12, 8), 0, 0);
  floor(14, 4, tex(diningFloor, 2.4, 14, 4), 0, 6);
  const RED = { color: 0xd9534f, roughness: 0.5 };
  const wall = (w: number, d: number, x: number, z: number) => {
    const len = Math.max(w, d);
    box(w, 2.4, d, { map: tex(kitchenWall, 1.2, len, 2.4), roughness: 0.4 }, x, 1.2, z);
    box(w + 0.02, 0.32, d + 0.02, RED, x, 2.255, z); // red band along the top, as in the concept art; 1 cm above the wall so the tops do not flicker
  };
  wall(12.4, 0.2, 0, -4.1); // back
  wall(0.2, 8, -6.1, 0); // left
  wall(0.2, 8, 6.1, 0); // right
  // Low front counter between kitchen and dining area; kept low so it never hides the front stations.
  box(12.4, 0.4, 0.3, RED, 0, 0.2, 3.95);
  box(12.5, 0.05, 0.4, { color: 0xe0a060, roughness: 0.5 }, 0, 0.42, 3.95);

  const resize = () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    labels.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  return {
    renderer,
    scene,
    camera,
    render() {
      renderer.render(scene, camera);
      labels.render(scene, camera);
    },
  };
}

/** Dining tables, placed off the guests' path from the door (x 6.5) to the order spots (z 5.2). */
export function dressDining(scene: THREE.Scene, models: Models) {
  const table = models.get('table_set');
  if (!table) return;
  for (const [x, z] of TABLES) {
    const { root } = cloneModel(table);
    root.position.set(x, 0, z);
    scene.add(root);
  }
}
