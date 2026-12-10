import * as THREE from 'three';

/**
 * The town around the restaurant: a road behind the back wall with cars, a row of shops,
 * people on the pavement, a park on the left, a car park with the sign on the right.
 * Plain shapes only; `sync(dt)` moves cars, people and trees.
 */
export function createSurroundings(scene: THREE.Scene) {
  let seed = 7; // fixed seed: the same town every load
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length)]!;
  const mat = (
    color: THREE.ColorRepresentation,
    extra: THREE.MeshStandardMaterialParameters = {},
  ) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra });
  const mesh = (
    geo: THREE.BufferGeometry,
    m: THREE.Material | THREE.Material[],
    x: number,
    y: number,
    z: number,
    parent: THREE.Object3D = scene,
  ) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  };
  const flat = (w: number, d: number, m: THREE.Material, x: number, z: number, y: number) => {
    const o = mesh(new THREE.PlaneGeometry(w, d), m, x, y, z);
    o.rotation.x = -Math.PI / 2;
    return o;
  };

  // Road (z -10.5..-5.5) with a dashed middle line, kerbs, and the far pavement.
  flat(160, 5, new THREE.MeshStandardMaterial({ map: roadTex(), roughness: 0.9 }), 0, -8, -0.015);
  const kerb = mat(0xb8b4ad);
  mesh(new THREE.BoxGeometry(160, 0.12, 0.2), kerb, 0, 0.0, -5.6);
  mesh(new THREE.BoxGeometry(160, 0.12, 0.2), kerb, 0, 0.0, -10.4);
  flat(160, 2.5, mat(0xa9a49c, { roughness: 0.95 }), 0, -11.75, -0.012);

  // Shops and flats across the road; lit windows, striped awnings.
  const WALLS = [0xf2c14e, 0xe76f51, 0x8ecae6, 0xf4a6c6, 0x90be6d, 0xffe8c2, 0xb388eb, 0xf7a072];
  const AWNINGS = [0xd9534f, 0x2a9d8f, 0x264653, 0xe9c46a, 0x3a86ff];
  const roof = mat(0x6b6460);
  for (let x = -45; x < 45;) {
    const w = 5 + rnd() * 5;
    const h = 4 + rnd() * 9;
    const wall = pick(WALLS);
    const win = new THREE.MeshStandardMaterial({ map: windowTex(wall, w, h), roughness: 0.6 });
    mesh(
      new THREE.BoxGeometry(w - 0.3, h, 7),
      [win, win, roof, roof, win, win],
      x + w / 2,
      h / 2,
      -16.5,
    );
    const awn = mesh(
      new THREE.BoxGeometry(w * 0.8, 0.08, 1.2),
      mat(pick(AWNINGS)),
      x + w / 2,
      2.6,
      -12.5,
    );
    awn.rotation.x = -0.35;
    x += w;
  }

  // Trees: trunk + two leafy blobs; they sway a little.
  const trunkGeo = new THREE.CylinderGeometry(0.12, 0.18, 1.6, 6);
  const leafGeo = new THREE.IcosahedronGeometry(1, 0);
  const trunkMat = mat(0x7a5230);
  const LEAVES = [0x4f9d3a, 0x6bb84a, 0x3e8a3a, 0x86c25a].map((c) => mat(c, { flatShading: true }));
  const trees: { o: THREE.Object3D; phase: number }[] = [];
  const tree = (x: number, z: number, s = 0.8 + rnd() * 0.6) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.scale.setScalar(s);
    mesh(trunkGeo, trunkMat, 0, 0.8, 0, g);
    const leaf = pick(LEAVES);
    mesh(leafGeo, leaf, 0, 2.2, 0, g).scale.set(1.2, 1.1, 1.2);
    mesh(leafGeo, leaf, 0.3, 2.9, 0.1, g).scale.setScalar(0.8);
    scene.add(g);
    trees.push({ o: g, phase: rnd() * 6 });
  };
  for (let x = -40; x <= 40; x += 7) tree(x + rnd() * 2, -13.3); // far pavement

  // Park on the left: trees, bushes, flower beds, a path and benches.
  const bushGeo = new THREE.IcosahedronGeometry(0.5, 0);
  const FLOWERS = [0xff5d8f, 0xffd166, 0xffffff, 0xc77dff, 0xff7b00].map((c) => mat(c));
  for (let i = 0; i < 16; i++) tree(-11 - rnd() * 18, -4 + rnd() * 16);
  for (let i = 0; i < 24; i++) {
    const b = mesh(bushGeo, pick(LEAVES), -9.3 - rnd() * 16, 0.3, -4.5 + rnd() * 15);
    b.scale.set(1 + rnd(), 0.8, 1 + rnd());
  }
  const petal = new THREE.SphereGeometry(0.09, 5, 4);
  for (let i = 0; i < 140; i++)
    mesh(petal, pick(FLOWERS), -9.2 - rnd() * 14, 0.1, -4.5 + rnd() * 14);
  flat(2, 15, mat(0xd8c3a0, { roughness: 1 }), -14, 2, -0.03); // gravel path
  const wood = mat(0x9c6b3c);
  for (const z of [-1, 4]) {
    mesh(new THREE.BoxGeometry(0.5, 0.08, 1.6), wood, -12.6, 0.45, z);
    mesh(new THREE.BoxGeometry(0.08, 0.5, 1.6), wood, -12.85, 0.7, z);
  }

  // Car park on the right (by the guests' door) with the restaurant sign.
  flat(
    12,
    15,
    new THREE.MeshStandardMaterial({ map: parkingTex(), roughness: 0.9 }),
    14.5,
    2,
    -0.018,
  );
  const CARS = [0xe63946, 0x1d3557, 0xf1faee, 0xffb703, 0x2a9d8f, 0x8d99ae, 0xfb8500, 0x6a4c93];
  for (let i = 0; i < 6; i++) {
    if (rnd() < 0.25) continue; // free space
    const c = car(pick(CARS));
    c.position.set(10.7 + (i % 2) * 7.6, 0, -2 + Math.floor(i / 2) * 3);
    c.rotation.y = i % 2 ? Math.PI : 0; // nose out of the bay
  }
  for (let i = 0; i < 3; i++) {
    const c = car(pick(CARS));
    c.position.set(10.7 + (i % 2) * 7.6, 0, 8 - Math.floor(i / 2) * 2.6);
    c.rotation.y = i % 2 ? Math.PI : 0; // nose out of the bay
  }
  mesh(
    new THREE.CylinderGeometry(0.12, 0.12, 5, 8),
    mat(0x555555, { metalness: 0.6 }),
    9.6,
    2.5,
    -4.6,
  );
  const sign = mesh(
    new THREE.BoxGeometry(5.3, 1, 0.2),
    [kerb, kerb, kerb, kerb, signMat(), signMat()],
    9.6,
    5.3,
    -4.6,
  );
  sign.rotation.y = -0.35;

  // Street lamps along the near pavement.
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.08, 3.6, 6);
  const poleMat = mat(0x3d405b, { metalness: 0.5 });
  const lampGeo = new THREE.SphereGeometry(0.22, 8, 6);
  const lampMat = mat(0xfff3c4, { emissive: 0xffe08a, emissiveIntensity: 0.8 });
  for (let x = -36; x <= 36; x += 12) {
    mesh(poleGeo, poleMat, x, 1.8, -5.35);
    mesh(lampGeo, lampMat, x, 3.65, -5.35);
  }

  // Traffic: two lanes, 3 cars each, evenly spaced on the 100 m loop at one speed so they never meet.
  const traffic = Array.from({ length: 6 }, (_, i) => {
    const o = car(pick(CARS));
    const dir = i % 2 ? -1 : 1;
    o.position.set(-50 + (i >> 1) * (100 / 3) + (dir > 0 ? 0 : 16), 0, dir > 0 ? -7 : -9);
    o.rotation.y = dir > 0 ? 0 : Math.PI;
    return { o, v: dir * 7 };
  });

  // People on both pavements and the strip behind the kitchen.
  const SHIRTS = [0xe63946, 0x457b9d, 0xffb703, 0x2a9d8f, 0xf4a261, 0x9b5de5, 0xffffff];
  const SKIN = [0xf1c27d, 0xc68642, 0x8d5524, 0xffdbac, 0xe0ac69].map((c) => mat(c));
  const bodyGeo = new THREE.CapsuleGeometry(0.2, 0.7, 3, 8);
  const headGeo = new THREE.SphereGeometry(0.15, 8, 6);
  const LANES = [-5, -11.4, -12.1];
  const people = Array.from({ length: 14 }, (_, i) => {
    const g = new THREE.Group();
    mesh(bodyGeo, mat(pick(SHIRTS)), 0, 0.6, 0, g);
    mesh(headGeo, pick(SKIN), 0, 1.3, 0, g);
    const v = (rnd() < 0.5 ? -1 : 1) * (0.9 + rnd() * 0.6);
    g.position.set(-40 + rnd() * 80, 0, LANES[i % 3]!);
    g.rotation.y = v > 0 ? Math.PI / 2 : -Math.PI / 2;
    scene.add(g);
    return { o: g, v, phase: rnd() * 6 };
  });

  function car(color: number) {
    const g = new THREE.Group();
    const paint = mat(color, { roughness: 0.35, metalness: 0.3 });
    mesh(new THREE.BoxGeometry(4, 0.7, 1.8), paint, 0, 0.6, 0, g);
    mesh(
      new THREE.BoxGeometry(2.2, 0.6, 1.6),
      mat(0x9fc5e8, { roughness: 0.1, metalness: 0.5 }),
      -0.2,
      1.2,
      0,
      g,
    );
    mesh(new THREE.BoxGeometry(2.1, 0.06, 1.62), paint, -0.2, 1.52, 0, g);
    const wheel = new THREE.CylinderGeometry(0.33, 0.33, 0.25, 10);
    const tyre = mat(0x222222);
    for (const [x, z] of <[number, number][]>[
      [1.3, 0.85],
      [1.3, -0.85],
      [-1.3, 0.85],
      [-1.3, -0.85],
    ])
      mesh(wheel, tyre, x, 0.33, z, g).rotation.x = Math.PI / 2;
    scene.add(g);
    return g;
  }

  let t = 0;
  return {
    sync(dt: number) {
      t += dt;
      for (const c of traffic) {
        c.o.position.x += c.v * dt;
        if (Math.abs(c.o.position.x) > 50) c.o.position.x -= Math.sign(c.v) * 100; // keep overshoot so spacing stays exact
      }
      for (const p of people) {
        p.o.position.x += p.v * dt;
        if (Math.abs(p.o.position.x) > 45) p.o.position.x = -Math.sign(p.v) * 45;
        p.o.position.y = Math.abs(Math.sin(t * 6 + p.phase)) * 0.06; // walking bob
      }
      for (const tr of trees) tr.o.rotation.z = Math.sin(t * 0.8 + tr.phase) * 0.03;
    },
  };
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!] as const;
}

function toTex(c: HTMLCanvasElement, rx: number, ry: number) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  return t;
}

/** Asphalt with a white dash in the middle; one tile = 4 m of road. */
function roadTex() {
  const [c, g] = canvas(64, 64);
  g.fillStyle = '#4a4a4f';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#f2f2f2';
  g.fillRect(0, 31, 36, 3);
  return toTex(c, 160 / 4, 1);
}

/** Facade: wall colour with a grid of windows, one window per 2.5 m. */
function windowTex(wall: number, w: number, h: number) {
  const [c, g] = canvas(64, 64);
  g.fillStyle = `#${wall.toString(16).padStart(6, '0')}`;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = Math.random() < 0.5 ? '#bde0fe' : '#fff1b8';
  g.fillRect(14, 12, 36, 38);
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.fillRect(14, 48, 36, 4);
  return toTex(c, Math.max(1, Math.round(w / 2.5)), Math.max(1, Math.round(h / 2.5)));
}

/** Car park: asphalt with white bay lines; one tile = one 3 m bay. */
function parkingTex() {
  const [c, g] = canvas(64, 64);
  g.fillStyle = '#55555a';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#eeeeee';
  g.fillRect(0, 0, 22, 2);
  g.fillRect(42, 0, 22, 2);
  return toTex(c, 1, 5);
}

function signMat() {
  const [c, g] = canvas(384, 72); // same aspect as the 5.3 x 1 box
  g.fillStyle = '#d9534f';
  g.fillRect(0, 0, 384, 72);
  g.fillStyle = '#ffd166';
  g.font = 'bold 34px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('GRILLE-O-MATIC', 192, 38, 360);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map: t,
    emissive: 0xffffff,
    emissiveMap: t,
    emissiveIntensity: 0.3,
  });
}
