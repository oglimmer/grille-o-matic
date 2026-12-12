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
  // Outside the building: a light sky that the far grass fades into (fog starts past the kitchen).
  const SKY = 0xcfe6f5;
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 30, 70);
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
  // Grass all around and a paved ring at the building, a little below the floors so they never flicker.
  const ground = (w: number, d: number, map: THREE.Texture, x: number, z: number, y: number) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({ map, roughness: 1 }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    scene.add(m);
  };
  ground(160, 160, noiseTex('#7aa65c', 0.18, 2, 160), 0, 2, -0.04);
  ground(17, 15, paversTex(), 0, 2, -0.02);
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
  box(12.36, 0.4, 0.3, RED, 0, 0.2, 3.95); // ends 2 cm inside the side walls: same-plane faces flicker
  box(12.5, 0.05, 0.4, { color: 0xe0a060, roughness: 0.5 }, 0, 0.42, 3.95);

  const resize = () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    labels.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    // Upright screens: open the view up, so they show the same width of kitchen as a square screen.
    camera.fov = THREE.MathUtils.radToDeg(
      2 * Math.atan(Math.tan(Math.PI / 8) / Math.min(1, camera.aspect)),
    );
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

/** Speckled color (grass) as a repeating canvas texture: `spread` = how much the specks vary. */
function noiseTex(base: string, spread: number, metres: number, size: number) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 2500; i++) {
    const k = 1 + (Math.random() * 2 - 1) * spread;
    g.fillStyle = `rgba(${k > 1 ? 255 : 0},${k > 1 ? 255 : 40},0,${Math.abs(k - 1) * 0.6})`;
    g.fillRect(Math.random() * 128, Math.random() * 128, 1, 2);
  }
  return repeatTex(c, size / metres);
}

/** Light grey square paving stones with darker gaps. */
function paversTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#6f6a64';
  g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 2; y++)
    for (let x = 0; x < 2; x++) {
      const v = 150 + Math.floor(Math.random() * 20);
      g.fillStyle = `rgb(${v},${v - 4},${v - 10})`;
      g.fillRect(x * 64 + 2, y * 64 + 2, 60, 60);
    }
  return repeatTex(c, 17 / 1.2); // one stone = 60 cm
}

function repeatTex(c: HTMLCanvasElement, repeat: number) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  return t;
}
