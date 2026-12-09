import * as THREE from 'three';
import type { Station } from '../sim/content';
import type { Db } from '../sim/items';
import { sauceAt, visualOf } from '../sim/items';
import type { State } from '../sim/state';
import { progressOf } from '../sim/stations';
import { colorOf, disposeChildren, makeItemMesh, makeLabel } from './assets';
import { cloneModel, tintSaturated, type Models } from './models';

const LOOK: Record<Station['type'], { color: number; h: number }> = {
  tray_dispenser: { color: 0x9ca3af, h: 1.0 },
  delivery_counter: { color: 0x2563eb, h: 1.0 },
  pantry: { color: 0xa16207, h: 1.8 },
  fridge: { color: 0xe5e7eb, h: 2.0 },
  wash: { color: 0x38bdf8, h: 0.9 },
  cutting: { color: 0xd6a36a, h: 0.9 },
  fryer: { color: 0xeab308, h: 0.95 },
  pan: { color: 0x475569, h: 0.9 },
  oven: { color: 0x7f1d1d, h: 1.1 },
  pot: { color: 0x0f766e, h: 0.9 },
  sauce: { color: 0xf97316, h: 0.8 },
  switch: { color: 0x334155, h: 1.0 },
  soda: { color: 0x7c3aed, h: 1.1 },
  trash: { color: 0x374151, h: 0.8 },
};
/** Station type → asset id in assets/manifest.json. */
const MODEL: Record<Station['type'], string> = {
  tray_dispenser: 'tray_dispenser',
  delivery_counter: 'delivery_counter',
  pantry: 'pantry_shelf',
  fridge: 'fridge',
  wash: 'wash_table',
  cutting: 'cutting_table',
  fryer: 'fryer',
  pan: 'pan_on_burner',
  oven: 'oven',
  pot: 'pot_on_stove',
  sauce: 'sauce_dispenser',
  switch: 'sauce_switch',
  soda: 'soda_fountain',
  trash: 'trash_can',
};
/** Moving part of each model (cut out by pipeline/blender/normalize.py, see `parts:` in the prompt file). */
const PART: Partial<Record<Station['type'], string>> = {
  oven: 'part_door',
  fryer: 'part_basket',
  pot: 'part_pot',
  sauce: 'part_pump',
  soda: 'part_nozzle',
};
/** Where items sit, metres up, where the model's top is not the surface (measured on the models). */
const ITEM_Y: Partial<Record<Station['type'], number>> = {
  oven: 0.48, // inside, on the floor behind the door (door spans y 0.42..1.07, see oven.yaml)
  cutting: 0.82, // on the board (top 0.81); other parts of the model go up to 0.9
};
const VARIANT_COLORS: Record<string, number> = {
  ketchup: 0xd01010,
  mustard: 0xe0c010,
  mayo: 0xf8f4e0,
  coke: 0x3a1a10,
  sprite: 0x5fcf5f,
  drpepper: 0x7a1428,
};

export const variantColor = (v?: string | null) => (v ? VARIANT_COLORS[v] : undefined) ?? 0xffffff;

const HOVER_GLOW = 0x9a5a00;

export const stationTitle = (id: string) =>
  id.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

export function createStationViews(scene: THREE.Scene, db: Db, models: Models) {
  // Picking, in two tiers: the visible meshes first (you click what you see), then a tight box
  // around each station as a small safety margin for gaps and thin parts.
  const pickMeshes: THREE.Mesh[] = [];
  const hitVolumes: THREE.Mesh[] = [];
  const occluders: THREE.Mesh[] = [];
  const views = db.content.stations.map((st) => {
    const look = LOOK[st.type];
    const g = new THREE.Group();
    g.position.set(st.position[0], 0, st.position[2]);
    g.rotation.y = st.rotationY;
    scene.add(g);

    const model = models.get(MODEL[st.type]);
    let part: THREE.Object3D | undefined;
    let glow: THREE.MeshStandardMaterial[];
    let tints: THREE.Color[] = []; // sauce bottles: recoloured in sync() when the sauce set changes
    if (model) {
      const { root, meshes } = cloneModel(model);
      const tint =
        st.type === 'sauce' ? 0xffffff : st.variant ? VARIANT_COLORS[st.variant] : undefined;
      if (tint !== undefined)
        tints = meshes.map((m) => tintSaturated(m.material as THREE.MeshStandardMaterial, tint));
      g.add(root);
      occluders.push(...meshes);
      pickMeshes.push(...meshes);
      glow = meshes.map((m) => m.material as THREE.MeshStandardMaterial);
      const name = PART[st.type];
      part = name ? root.getObjectByName(name) : undefined;
    } else {
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(
          st.type === 'soda' || st.type === 'sauce' || st.type === 'switch' ? 0.6 : 0.9,
          look.h,
          0.8,
        ),
        new THREE.MeshStandardMaterial({
          color: (st.variant && VARIANT_COLORS[st.variant]) ?? look.color,
          transparent: true,
        }),
      );
      body.position.y = look.h / 2;
      glow = [body.material];
      g.add(body);
      occluders.push(body);
      pickMeshes.push(body);
    }
    g.traverse((o) => (o.userData.stationId = st.id));

    // Invisible margin box: the station's own bounds plus 8 cm (the old 2 m tall box stole clicks
    // from the stations behind it in the high default view).
    g.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(g).expandByScalar(0.08);
    const size = bounds.getSize(new THREE.Vector3());
    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(size.x, size.y, size.z),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    bounds.getCenter(hit.position);
    hit.userData.stationId = st.id;
    scene.add(hit);
    hitVolumes.push(hit);

    const label = makeLabel('station-label', stationTitle(st.id));
    label.position.set(0, look.h / 2, 0.2); // the middle of the station, inside its click box
    g.add(label);

    const ring = makeLabel('ring');
    ring.position.set(0, look.h + 0.9, 0);
    ring.visible = false;
    g.add(ring);

    const items = new THREE.Group();
    items.position.set(0, ITEM_Y[st.type] ?? look.h + 0.04, 0.1);
    g.add(items);

    // Rest pose of the moving part, and its current motion value (0..1, damped).
    const rest = part && { pos: part.position.clone(), rot: part.rotation.clone() };
    return { st, ring, items, sig: '', part, rest, k: 0, label: label.element, glow, tints };
  });

  let time = 0;
  return {
    /** Pick tiers for setupPicking: exact meshes first, then the margin boxes. */
    pickTiers: [pickMeshes, hitVolumes],
    occluders,
    /** Make one station's label glow (tutorial); null clears it. */
    highlight(id: string | null) {
      for (const v of views) v.label.classList.toggle('hint', v.st.id === id);
    },
    /** Warm glow on the station under the mouse (null: none). Each station has its own material copies. */
    hover(id: string | null) {
      for (const v of views)
        for (const m of v.glow) {
          m.emissive.setHex(v.st.id === id ? HOVER_GLOW : 0x000000);
          m.emissiveIntensity = 1;
        }
    },
    sync(s: State, dt: number) {
      time += dt;
      const r = s.robot.current;
      for (const v of views) {
        const slots = s.stations[v.st.id] ?? [];
        if (v.st.type === 'sauce') {
          const sauce = sauceAt(s, db, v.st.id);
          const name = sauce?.name ?? '';
          if (v.label.textContent !== name) {
            v.label.textContent = name;
            for (const c of v.tints)
              c.set(sauce?.visual.portion ? colorOf(sauce.visual.portion) : 0xffffff);
          }
        }
        const sig = slots.map((i) => `${i.uid}:${i.state}`).join();
        if (sig !== v.sig) {
          v.sig = sig;
          disposeChildren(v.items);
          slots.forEach((it, i) => {
            const m = makeItemMesh(visualOf(db, it));
            m.position.y = 0.005 + i * 0.08;
            v.items.add(m);
          });
        }

        // Ring: cooking progress, or the robot's work at an attended station.
        let p: { k: number; burning: boolean } | null = null;
        if (r?.phase === 'act' && r.cmd.station === v.st.id && v.st.attended)
          p = { k: r.t / r.duration, burning: false };
        else if (slots[0]) p = progressOf(db, v.st.id, slots[0]);
        v.ring.visible = !!p;
        if (p) {
          const el = v.ring.element;
          el.style.setProperty('--k', String(p.k));
          el.classList.toggle('burning', p.burning);
        }

        // Station tweens (PLAN M4).
        if (v.part && v.rest) {
          const working = r?.phase === 'act' && r.cmd.station === v.st.id;
          const wk = working
            ? Math.sin(Math.PI * Math.min(1, r.t / Math.max(r.duration, 1e-6)))
            : 0;
          const { part, rest } = v;
          part.position.copy(rest.pos);
          part.rotation.copy(rest.rot);
          switch (v.st.type) {
            case 'oven': // the door turns down on its bottom hinge while the robot works
              v.k = THREE.MathUtils.damp(v.k, working ? 1 : 0, 10, dt);
              part.rotation.x = rest.rot.x + v.k * 1.3;
              break;
            case 'fryer': // the basket sits in the oil while something cooks
              v.k = THREE.MathUtils.damp(v.k, slots.length ? 1 : 0, 6, dt);
              part.position.y -= v.k * 0.09;
              break;
            case 'pot': {
              // the pot rattles while it cooks, harder when it burns
              const amp = !slots[0] ? 0 : p?.burning ? 0.025 : 0.008;
              v.k = THREE.MathUtils.damp(v.k, amp, 5, dt);
              part.rotation.z = Math.sin(time * 37) * v.k;
              part.rotation.x = Math.sin(time * 29) * v.k;
              break;
            }
            case 'sauce': // the pump goes down when the robot presses it
              part.position.y -= wk * 0.04;
              break;
            case 'soda': // the button and nozzle go in when the robot presses
              part.position.z -= wk * 0.025;
              break;
          }
        }
      }
    },
  };
}
