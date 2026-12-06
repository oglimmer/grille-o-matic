import * as THREE from 'three';

// Food as small hand-built shapes in the style of assets/concept/style/props_sheet.png (PLAN §7:
// trivial props are primitives, not Tripo models). Geometries and materials are shared and never
// disposed; every item is a Group, so disposeChildren() leaves them alone.
// Sizes: footprint up to ~0.28 m, height ~0.08 m, so items stack on the tray every 0.08 m.

const mats = new Map<string, THREE.MeshStandardMaterial>();
const mat = (color: string, roughness = 0.6) => {
  const key = `${color}/${roughness}`;
  let m = mats.get(key);
  if (!m) mats.set(key, (m = new THREE.MeshStandardMaterial({ color, roughness })));
  return m;
};

const matDouble = (color: string) => {
  const key = `${color}/double`;
  let m = mats.get(key);
  if (!m)
    mats.set(
      key,
      (m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide })),
    );
  return m;
};

const geos = new Map<string, THREE.BufferGeometry>();
const geo = (key: string, make: () => THREE.BufferGeometry) => {
  let g = geos.get(key);
  if (!g) geos.set(key, (g = make()));
  return g;
};
const SPHERE = () => geo('sphere', () => new THREE.SphereGeometry(1, 16, 12));
const DOME = () =>
  geo('dome', () => new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2));
const DISC = () => geo('disc', () => new THREE.CylinderGeometry(1, 1, 1, 20));
const BOX = () => geo('box', () => new THREE.BoxGeometry(1, 1, 1));
const CAPSULE = () => geo('capsule', () => new THREE.CapsuleGeometry(1, 2, 4, 10));
const LUMP = () => geo('lump', () => new THREE.IcosahedronGeometry(1, 1));
const CONE = () => geo('cone', () => new THREE.ConeGeometry(1, 1, 16));
const CUP = () => geo('cup', () => new THREE.CylinderGeometry(0.08, 0.065, 0.22, 16, 1, true));
const BAND = () => geo('band', () => new THREE.CylinderGeometry(1, 1, 1, 16, 1, true));

type Part = [
  geometry: THREE.BufferGeometry,
  color: string,
  pos: [number, number, number],
  scale: [number, number, number],
  rotY?: number,
  rotZ?: number,
];

function build(parts: Part[]): THREE.Group {
  const g = new THREE.Group();
  for (const [gm, color, pos, scale, rotY = 0, rotZ = 0] of parts) {
    const open = gm === geos.get('cup') || gm === geos.get('band');
    const m = new THREE.Mesh(gm, open ? matDouble(color) : mat(color));
    m.position.set(...pos);
    m.scale.set(...scale);
    m.rotation.set(0, rotY, rotZ);
    g.add(m);
  }
  return g;
}

const STATE_COLOR = { raw: '#d9707a', cooked: '#7a4a2a', burnt: '#262020' };

const patty = (c: string): Part[] => [[DISC(), c, [0, 0.02, 0], [0.12, 0.04, 0.12]]];
const sausage = (c: string): Part[] => [
  [CAPSULE(), c, [0, 0.03, 0], [0.03, 0.06, 0.03], 0, Math.PI / 2],
];
const fries = (c: string): Part[] =>
  [-0.06, -0.02, 0.02, 0.06, 0].map((x, i) => [
    BOX(),
    c,
    [x, 0.015 + (i === 4 ? 0.03 : 0), (i % 2) * 0.03 - 0.015],
    [0.022, 0.022, 0.2],
    i * 0.35 - 0.6,
  ]);
const pizza = (top: string, crust: string, dots?: string): Part[] => [
  [DISC(), crust, [0, 0.012, 0], [0.14, 0.024, 0.14]],
  [DISC(), top, [0, 0.026, 0], [0.12, 0.006, 0.12]],
  ...(dots
    ? [0, 1, 2, 3, 4].map((i): Part => [
        DISC(),
        dots,
        [Math.cos(i * 1.26) * 0.07, 0.031, Math.sin(i * 1.26) * 0.07],
        [0.022, 0.006, 0.022],
      ])
    : []),
];
const soup = (c: string): Part[] => [
  [DISC(), '#b0b4bb', [0, 0.04, 0], [0.11, 0.08, 0.11]],
  [DISC(), c, [0, 0.081, 0], [0.095, 0.004, 0.095]],
];
const cup = (liquid?: string): Part[] => [
  [CUP(), '#f4f1ea', [0, 0.11, 0], [1, 1, 1]],
  [BAND(), '#d9534f', [0, 0.11, 0], [0.0735, 0.05, 0.0735]],
  [DISC(), '#f4f1ea', [0, 0.004, 0], [0.066, 0.008, 0.066]],
  ...(liquid
    ? ([
        [DISC(), liquid, [0, 0.2, 0], [0.075, 0.01, 0.075]],
        [DISC(), '#d9534f', [0.02, 0.27, 0], [0.008, 0.16, 0.008], 0, -0.25],
      ] as Part[])
    : []),
];
const blob = (c: string): Part[] => [
  [DOME(), c, [0, 0, 0], [0.07, 0.04, 0.07]],
  [CONE(), c, [0, 0.055, 0], [0.04, 0.04, 0.04]],
];

const RECIPES: Record<string, () => Part[]> = {
  bun: () => [
    [DOME(), '#e0a85a', [0, 0.02, 0], [0.12, 0.07, 0.12]],
    [DISC(), '#d89a50', [0, 0.01, 0], [0.12, 0.02, 0.12]],
  ],
  hotdog_bun: () => [[CAPSULE(), '#e0a85a', [0, 0.035, 0], [0.045, 0.07, 0.045], 0, Math.PI / 2]],
  patty_raw: () => patty(STATE_COLOR.raw),
  patty_cooked: () => patty(STATE_COLOR.cooked),
  patty_burnt: () => patty(STATE_COLOR.burnt),
  sausage_raw: () => sausage('#e89090'),
  sausage_cooked: () => sausage('#b5532d'),
  sausage_burnt: () => sausage(STATE_COLOR.burnt),
  potato: () => [[SPHERE(), '#b8925a', [0, 0.05, 0], [0.09, 0.05, 0.06]]],
  fries_raw: () => fries('#f3e6b0'),
  fries_cooked: () => fries('#f0b030'),
  fries_burnt: () => fries('#3a2414'),
  lettuce_whole: () => [[LUMP(), '#6fb83f', [0, 0.07, 0], [0.09, 0.07, 0.09]]],
  lettuce_cut: () =>
    [0, 1, 2, 3].map((i): Part => [
      BOX(),
      i % 2 ? '#9edc6c' : '#7cc850',
      [(i - 1.5) * 0.04, 0.01 + i * 0.006, (i % 2) * 0.03],
      [0.1, 0.01, 0.06],
      i * 0.7,
    ]),
  tomato_whole: () => [
    [SPHERE(), '#d8321e', [0, 0.06, 0], [0.07, 0.06, 0.07]],
    [CONE(), '#3f8f2a', [0, 0.125, 0], [0.025, 0.02, 0.025]],
  ],
  tomato_cut: () => [
    [DISC(), '#e8452e', [-0.04, 0.008, 0], [0.06, 0.016, 0.06]],
    [DISC(), '#e8452e', [0.04, 0.02, 0.01], [0.06, 0.016, 0.06]],
  ],
  cheese_slice: () => [[BOX(), '#f2c824', [0, 0.006, 0], [0.18, 0.012, 0.18], 0.3]],
  pizza_raw: () => pizza('#d8452e', '#f0dcae'),
  pizza_baked: () => pizza('#f2c04a', '#e3a457', '#b8322a'),
  pizza_burnt: () => pizza('#3a2414', '#4a3020'),
  soup_mix: () => soup('#d8b48a'),
  soup_cooked: () => soup('#d85a2a'),
  soup_burnt: () => soup('#3a2414'),
  cup_empty: () => cup(),
  cup_full_coke: () => cup('#3a1a10'),
  cup_full_sprite: () => cup('#c8f0a0'),
  cup_full_drpepper: () => cup('#7a1428'),
  sauce_ketchup: () => blob('#d01010'),
  sauce_mustard: () => blob('#e0c010'),
  sauce_mayo: () => blob('#f8f4e0'),
};

/** The food shape for a visual id, or null if there is none (the caller draws a box). */
export function makeFood(visual: string): THREE.Group | null {
  const r = RECIPES[visual];
  return r ? build(r()) : null;
}

export const FOOD_VISUALS = Object.keys(RECIPES);
