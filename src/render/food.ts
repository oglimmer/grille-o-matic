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
const BROWN = '#8a5a3a';

const patty = (c: string): Part[] => [[DISC(), c, [0, 0.02, 0], [0.12, 0.04, 0.12]]];
const sausage = (c: string): Part[] => [
  [CAPSULE(), c, [0, 0.03, 0], [0.03, 0.06, 0.03], 0, Math.PI / 2],
];
/** Sticks side by side: fries, asparagus, pasta. */
const sticks =
  (len = 0.2, w = 0.022) =>
  (c: string): Part[] =>
    [-0.06, -0.02, 0.02, 0.06, 0].map((x, i) => [
      BOX(),
      c,
      [x, w / 2 + (i === 4 ? w : 0), (i % 2) * 0.03 - 0.015],
      [w, w, len],
      i * 0.35 - 0.6,
    ]);
const fries = sticks();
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
const bowl = (c: string): Part[] => [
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
const slab =
  (w = 0.2, d = 0.13, h = 0.035) =>
  (c: string): Part[] => [[BOX(), c, [0, h / 2, 0], [w, h, d]]];
/** Three overlapping round slices. */
const slices =
  (r = 0.06) =>
  (c: string): Part[] =>
    [-1, 0, 1].map((i): Part => [
      DISC(),
      c,
      [i * r * 0.9, 0.008 + (i + 1) * 0.006, 0],
      [r, 0.012, r],
    ]);
/** A small heap of balls (peas, onions) or cubes (chunks). */
const heap =
  (r = 0.025, n = 7, cubes = false) =>
  (c: string): Part[] =>
    Array.from({ length: n }, (_, i): Part => {
      const a = i * 2.4;
      const d = i ? 0.035 + (i % 2) * 0.03 : 0;
      return [
        cubes ? BOX() : SPHERE(),
        c,
        [Math.cos(a) * d, r, Math.sin(a) * d],
        [r, r, r].map((v) => (cubes ? v * 1.6 : v)) as Part[3],
        a,
      ];
    });
const pile = (c: string): Part[] => [[DOME(), c, [0, 0, 0], [0.11, 0.05, 0.11]]];
const lying = (c: string, r: number, len: number): Part[] => [
  [CAPSULE(), c, [0, r, 0], [r, len, r], 0, Math.PI / 2],
];
const drumstick = (c: string): Part[] => [
  [SPHERE(), c, [0.03, 0.04, 0], [0.06, 0.04, 0.045]],
  [CAPSULE(), '#f4ecd8', [-0.07, 0.015, 0], [0.012, 0.03, 0.012], 0, Math.PI / 2],
];
const skewer = (c: string): Part[] => [
  [CAPSULE(), '#d8b080', [0, 0.03, 0], [0.006, 0.1, 0.006], 0, Math.PI / 2],
  ...[-0.06, 0, 0.06].map((x): Part => [BOX(), c, [x, 0.03, 0], [0.045, 0.045, 0.045], x * 5]),
];
const halfEgg = (c: string): Part[] => [
  [DOME(), c, [-0.035, 0, 0], [0.035, 0.03, 0.045]],
  [DOME(), c, [0.035, 0, 0], [0.035, 0.03, 0.045]],
  [DISC(), '#f2c020', [-0.035, 0.031, 0], [0.016, 0.004, 0.016]],
  [DISC(), '#f2c020', [0.035, 0.031, 0], [0.016, 0.004, 0.016]],
];

type Shape = (c: string) => Part[];
/** `<name>_raw` is its own shape; `_cut`, `_cooked` and `_burnt` share one shape in three colors. */
const stages = (name: string, raw: () => Part[], shape: Shape, cut: string, cooked = BROWN) => ({
  [`${name}_raw`]: raw,
  [`${name}_cut`]: () => shape(cut),
  [`${name}_cooked`]: () => shape(cooked),
  [`${name}_burnt`]: () => shape(STATE_COLOR.burnt),
});
/** Same shape raw and cooked (no cutting first). */
const same = (name: string, shape: Shape, raw: string, cooked = BROWN) =>
  stages(name, () => shape(raw), shape, raw, cooked);

const RECIPES: Record<string, () => Part[]> = {
  // Fridge
  ...stages('tongue', () => slab(0.2, 0.1, 0.04)('#c9828a'), slices(), '#c9828a'),
  ...stages('steak', () => slab()('#b8323c'), slab(0.16, 0.12), '#b8323c'),
  ...stages('filet', () => slab(0.14, 0.1, 0.05)('#a82a34'), slices(0.05), '#a82a34'),
  ...stages(
    'chicken',
    () => [[SPHERE(), '#f0c8b0', [0, 0.06, 0], [0.1, 0.06, 0.08]]],
    heap(0.025, 6, true),
    '#f0c8b0',
    '#d89040',
  ),
  ...same('drumstick', drumstick, '#f0c8b0', '#c87830'),
  ...same('skewer', skewer, '#b8323c'),
  ...stages(
    'fish',
    () => slab(0.2, 0.1, 0.025)('#f0d8d0'),
    slab(0.14, 0.09, 0.025),
    '#f0d8d0',
    '#d8a050',
  ),
  ...stages('roastbeef', () => slab(0.18, 0.12, 0.06)('#8a2a30'), slices(), '#c05a60'),
  ...stages('patty', () => patty(STATE_COLOR.raw), patty, STATE_COLOR.raw, STATE_COLOR.cooked),
  ...stages('sausage', () => sausage('#e89090'), sausage, '#e89090', '#b5532d'),
  cheese_raw: () => slab(0.12, 0.1, 0.07)('#f2c824'),
  cheese_cut: () => [[BOX(), '#f2c824', [0, 0.006, 0], [0.18, 0.012, 0.18], 0.3]],
  ...stages(
    'egg',
    () => [[SPHERE(), '#f4ead8', [0, 0.045, 0], [0.035, 0.045, 0.035]]],
    halfEgg,
    '#fafafa',
    '#fafafa',
  ),
  ...stages('omelett', () => bowl('#f4d040'), slab(0.16, 0.1, 0.02), '#f4d040', '#f0c040'),
  ham_raw: () => slab(0.16, 0.12, 0.06)('#e89aa0'),
  ham_cut: () => slices()('#f0a8b0'),
  // Pantry
  ...stages(
    'potato',
    () => [[SPHERE(), '#b8925a', [0, 0.05, 0], [0.09, 0.05, 0.06]]],
    heap(0.022, 7, true),
    '#f0dca0',
    '#fbe9a0',
  ),
  ...stages(
    'spinach',
    () => [[LUMP(), '#3f7f2a', [0, 0.06, 0], [0.08, 0.06, 0.08]]],
    pile,
    '#4f8f3a',
    '#2f5a1e',
  ),
  bun_raw: () => [
    [DOME(), '#e0a85a', [0, 0.02, 0], [0.12, 0.07, 0.12]],
    [DISC(), '#d89a50', [0, 0.01, 0], [0.12, 0.02, 0.12]],
  ],
  bun_cut: () => [
    [DISC(), '#d89a50', [-0.07, 0.01, 0], [0.1, 0.02, 0.1]],
    [DOME(), '#e0a85a', [0.07, 0, 0], [0.1, 0.06, 0.1]],
  ],
  ...same('fries', fries, '#f3e6b0', '#f0b030'),
  ...same('pasta', sticks(0.16, 0.01), '#f0dca0', '#f4e4b0'),
  pizza_raw: () => pizza('#d8452e', '#f0dcae'),
  pizza_cooked: () => pizza('#f2c04a', '#e3a457', '#b8322a'),
  pizza_burnt: () => pizza('#3a2414', '#4a3020'),
  ...stages('leek', () => lying('#a8d070', 0.025, 0.1), slices(0.035), '#d8ecc0', '#b8d890'),
  ...stages('carrot', () => lying('#f07820', 0.02, 0.08), slices(0.03), '#f08830', '#e86818'),
  tomato_raw: () => [
    [SPHERE(), '#d8321e', [0, 0.06, 0], [0.07, 0.06, 0.07]],
    [CONE(), '#3f8f2a', [0, 0.125, 0], [0.025, 0.02, 0.025]],
  ],
  tomato_cut: () => [
    [DISC(), '#e8452e', [-0.04, 0.008, 0], [0.06, 0.016, 0.06]],
    [DISC(), '#e8452e', [0.04, 0.02, 0.01], [0.06, 0.016, 0.06]],
  ],
  ...stages('rice', () => bowl('#f4f0e4'), pile, '#f4f0e4', '#fafaf4'),
  ...stages('peas', () => lying('#7cc850', 0.02, 0.06), heap(0.014, 9), '#7cc850', '#6cc040'),
  cucumber_raw: () => lying('#2f6a2a', 0.03, 0.12),
  cucumber_cut: () => slices(0.035)('#c8e8a0'),
  ...stages(
    'onion',
    () => [[SPHERE(), '#e0c890', [0, 0.05, 0], [0.05, 0.05, 0.05]]],
    slices(0.045),
    '#f4ecd0',
    '#d8a050',
  ),
  pearl_onion_raw: () => heap(0.02, 5)('#f4f0e0'),
  pearl_onion_cut: () => heap(0.014, 8)('#f4f0e0'),
  ...stages(
    'asparagus',
    () => sticks(0.2, 0.016)('#8cb84a'),
    sticks(0.1, 0.016),
    '#8cb84a',
    '#7aa83a',
  ),
  lettuce_raw: () => [[LUMP(), '#6fb83f', [0, 0.07, 0], [0.09, 0.07, 0.09]]],
  lettuce_cut: () =>
    [0, 1, 2, 3].map((i): Part => [
      BOX(),
      i % 2 ? '#9edc6c' : '#7cc850',
      [(i - 1.5) * 0.04, 0.01 + i * 0.006, (i % 2) * 0.03],
      [0.1, 0.01, 0.06],
      i * 0.7,
    ]),
  ...stages('mushroom', () => heap(0.03, 4)('#d8c8b0'), slices(0.035), '#e0d4c0', '#a07850'),
  gherkin_raw: () => lying('#4a7a2a', 0.02, 0.07),
  gherkin_cut: () => slices(0.025)('#8ab050'),
  // Sauces and drinks
  cup_empty: () => cup(),
  cup_full_coke: () => cup('#3a1a10'),
  cup_full_sprite: () => cup('#c8f0a0'),
  cup_full_drpepper: () => cup('#7a1428'),
  sauce_ketchup: () => blob('#d01010'),
  sauce_mustard: () => blob('#e0c010'),
  sauce_mayo: () => blob('#f8f4e0'),
  sauce_white: () => blob('#e6dfcc'),
  sauce_hunter: () => blob('#6a3a1a'),
  sauce_cheese: () => blob('#f0a020'),
};

/** The food shape for a visual id, or null if there is none (the caller draws a box). */
export function makeFood(visual: string): THREE.Group | null {
  const r = RECIPES[visual];
  return r ? build(r()) : null;
}

export const FOOD_VISUALS = Object.keys(RECIPES);

/** The main color of a food shape (its first part), for UI chips. */
export const foodColor = (visual: string) => RECIPES[visual]?.()[0]?.[1];
