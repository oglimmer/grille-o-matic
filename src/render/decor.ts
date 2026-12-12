import * as THREE from 'three';
import burger from '../../assets/textures/decor_poster_burger.webp?url';
import pizza from '../../assets/textures/decor_poster_pizza.webp?url';
import chalk from '../../assets/textures/decor_chalkboard.webp?url';
import clock from '../../assets/textures/decor_wall_clock.webp?url';
import type { Models } from './models';

/** Inner faces of the kitchen walls (see createScene). */
const BACK = -4.0;
const SIDE = 6.0;
type Wall = 'back' | 'left' | 'right';
const TURN: Record<Wall, number> = { back: 0, left: Math.PI / 2, right: -Math.PI / 2 };

/**
 * Things that make the kitchen look lived in: pictures and a clock on the walls, shelves,
 * crates and a mop bucket in the free corners, rubber mats and drains on the floor.
 * Only looks: the sim knows nothing of it. A missing model is just left out.
 */
export function dressKitchen(scene: THREE.Scene, models: Models) {
  // `along` = x on the back wall, z on a side wall; `y` = model bottom / picture centre. Keep tops under 2.0 m: the red band starts at 2.1 m.
  const onWall = (o: THREE.Object3D, wall: Wall, along: number, y: number) => {
    o.rotation.y = TURN[wall];
    o.position.set(wall === 'back' ? along : 0, y, wall === 'back' ? 0 : along);
    o.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(o);
    // Push it flat against the wall, 1 cm off so it never flickers.
    if (wall === 'back') o.position.z += BACK + 0.01 - box.min.z;
    if (wall === 'left') o.position.x += -SIDE + 0.01 - box.min.x;
    if (wall === 'right') o.position.x += SIDE - 0.01 - box.max.x;
    scene.add(o);
  };

  const loader = new THREE.TextureLoader();
  const picture = (
    url: string,
    geo: THREE.BufferGeometry,
    wall: Wall,
    along: number,
    y: number,
  ) => {
    const map = loader.load(url);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, roughness: 0.6 }));
    onWall(m, wall, along, y);
    return m;
  };
  picture(chalk, new THREE.PlaneGeometry(1.0, 0.96), 'back', -0.4, 1.45); // over the cutting table
  picture(burger, new THREE.PlaneGeometry(0.8, 0.8), 'back', 3.07, 1.5); // over the pots
  const face = picture(clock, new THREE.CircleGeometry(0.25, 32), 'back', 5.3, 1.65);
  // Clock hands: boxes that turn about the face centre (the marks start 0.156 m out).
  const black = new THREE.MeshStandardMaterial({ color: 0x1b1b1f, roughness: 0.5 });
  const hand = (len: number, w: number, z: number) => {
    const geo = new THREE.BoxGeometry(w, len, 0.006).translate(0, len / 2 - 0.015, 0);
    const m = new THREE.Mesh(geo, black);
    m.position.z = z;
    face.add(m);
    return m;
  };
  const hourHand = hand(0.095, 0.02, 0.006);
  const minuteHand = hand(0.14, 0.013, 0.013);
  face.add(
    new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.02, 12).rotateX(Math.PI / 2), black),
  );
  picture(pizza, new THREE.PlaneGeometry(0.8, 0.8), 'left', -1.6, 1.5); // over the ovens

  const model = (id: string) => models.get(id)?.clone(true);
  const put = (id: string, wall: Wall | null, x: number, y: number, z: number) => {
    const o = model(id);
    if (!o) return;
    if (wall) return onWall(o, wall, wall === 'back' ? x : z, y);
    o.position.set(x, y, z);
    scene.add(o);
  };
  put('wall_shelf', 'back', -1.81, 1.35, 0); // over the wash table
  put('utensil_rack', 'right', 0, 1.35, -0.75); // over the pans
  put('veg_crates', null, 5.4, 0, -3.55); // back right corner
  put('potato_sacks', null, -5.3, 0, -3.5); // back left corner
  put('mop_bucket', null, -5.4, 0, 3.4); // front left corner

  // Table under the three soda fountains (x 1.4..2.9, z 3.4; top at STAND.soda.y = 0.4).
  const wood = new THREE.MeshStandardMaterial({ color: 0xe0a060, roughness: 0.5 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x9ca3af, metalness: 0.6, roughness: 0.4 });
  const top = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.05, 0.6), wood);
  top.position.set(2.15, 0.375, 3.4);
  scene.add(top);
  for (const x of [-1.08, 1.08])
    for (const z of [-0.26, 0.26]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.35, 0.05), steel);
      leg.position.set(2.15 + x, 0.175, 3.4 + z);
      scene.add(leg);
    }

  // Steel stand under the three sauce dispensers (x 5.4, z 0.6..1.8; top at STAND.sauce.y = 0.3).
  const stand = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 1.6), steel);
  stand.position.set(5.4, 0.15, 1.2);
  scene.add(stand);

  // Rubber mats in front of the fryers and the stove, drains between.
  const flat = (w: number, d: number, mat: THREE.Material, x: number, z: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.006, z);
    scene.add(m);
  };
  const ON_FLOOR = { polygonOffset: true, polygonOffsetFactor: -1, roughness: 0.95 };
  const mat = (w: number, d: number) =>
    new THREE.MeshStandardMaterial({ map: matTex(w, d), ...ON_FLOOR });
  flat(0.6, 4.2, mat(0.6, 4.2), -4.72, -0.5);
  flat(0.6, 4.2, mat(0.6, 4.2), 4.72, 0.55);
  const drain = new THREE.MeshStandardMaterial({ map: drainTex(), metalness: 0.6, ...ON_FLOOR });
  for (const [x, z] of [
    [-2.2, 0.4],
    [2.2, -1.2],
    [0.2, 1.6],
  ] as [number, number][])
    flat(0.35, 0.35, drain, x, z);

  return {
    /** `shiftDone` 0..1 → wall time 9:00..17:00 (it stays at 17:00 while the last guests eat). */
    sync(shiftDone: number) {
      const hours = clockHours(shiftDone);
      hourHand.rotation.z = -((hours % 12) / 12) * Math.PI * 2;
      minuteHand.rotation.z = -(hours % 1) * Math.PI * 2;
    },
  };
}

/** Shift progress 0..1 → hours on the wall clock: 9 at the start, 17 at the end. */
export function clockHours(shiftDone: number) {
  return 9 + 8 * Math.min(1, Math.max(0, shiftDone || 0));
}

/** Black rubber kitchen mat with a grid of holes, tiled at 20 cm. */
function matTex(w: number, d: number) {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  g.fillStyle = '#4a4c52';
  g.fillRect(0, 0, 32, 32);
  g.fillStyle = '#2a2b30';
  for (const [x, y] of [
    [8, 8],
    [24, 8],
    [8, 24],
    [24, 24],
  ]) {
    g.beginPath();
    g.arc(x!, y!, 4, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(w / 0.2, d / 0.2);
  return t;
}

/** Square steel floor drain with slots. */
function drainTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#9aa0a6';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#2b2d31';
  for (let i = 0; i < 6; i++) g.fillRect(10, 9 + i * 8, 44, 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
