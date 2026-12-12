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
  fryer: 0.62, // in the basket: it spans y 0.66..0.8 (fryer.yaml) and sinks 0.09 while it cooks
  cutting: 0.82, // on the board (top 0.81); other parts of the model go up to 0.9
  pan: 0.75, // on the pan floor (0.73); the rim is at 0.9
  pot: 0.84, // in the water (surface 0.84); the rim is at 0.9
  wash: 0.42, // on the basin floor (0.40); the counter is at 0.53, the faucet goes up to 0.9
};
/** Where items sit across the station [x, z], where not the default [0, 0.1]. */
const ITEM_XZ: Partial<Record<Station['type'], [number, number]>> = {
  fryer: [0, -0.02], // back half of the basket, toward the wall
  pan: [0, -0.05], // middle of the pan (z -0.35..0.2)
  pot: [0, 0], // middle of the pot
  wash: [0.12, 0.08], // middle of the basin (x -0.05..0.25, z -0.05..0.15), clear of the faucet
};
/** Stations that stand on a table (see dressKitchen): the model goes up `y` metres and shrinks to `scale`. */
const STAND: Partial<Record<Station['type'], { y: number; scale: number }>> = {
  sauce: { y: 0.3, scale: 0.8 }, // pump 0.3 + 0.66..0.83 * 0.8 = 0.83..0.96, around the 0.9 interact height
  soda: { y: 0.4, scale: 0.75 }, // nozzle 0.4 + 0.55 * 0.75 = 0.81, near the 0.9 interact height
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
    let doors: THREE.Object3D[] = []; // fridge: open while the robot is at it (fridge.yaml parts)
    let glow: THREE.MeshStandardMaterial[];
    let tints: THREE.Color[] = []; // sauce bottles: recoloured in sync() when the sauce set changes
    if (model) {
      const { root, meshes } = cloneModel(model);
      const tint =
        st.type === 'sauce' ? 0xffffff : st.variant ? VARIANT_COLORS[st.variant] : undefined;
      if (tint !== undefined)
        tints = meshes.map((m) => tintSaturated(m.material as THREE.MeshStandardMaterial, tint));
      const stand = STAND[st.type];
      if (stand) {
        root.position.y += stand.y;
        root.scale.multiplyScalar(stand.scale);
      }
      g.add(root);
      occluders.push(...meshes);
      pickMeshes.push(...meshes);
      glow = meshes.map((m) => m.material as THREE.MeshStandardMaterial);
      const name = PART[st.type];
      part = name ? root.getObjectByName(name) : undefined;
      if (st.type === 'fridge') {
        doors = ['part_door_top', 'part_door_bottom'].flatMap((n) => root.getObjectByName(n) ?? []);
        if (doors.length) g.add(fridgeInside(db, st.id));
        doors.forEach(lineDoor);
      }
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

    const label = makeLabel(
      'station-label',
      // soda stations share their drink's id: show its name ("Dr. Pepper", not "Soda drpepper")
      db.content.recipes.find((r) => r.id === st.id)?.name ?? stationTitle(st.id),
    );
    label.position.set(0, look.h / 2, 0.2); // the middle of the station, inside its click box
    g.add(label);

    const ring = makeLabel('ring');
    ring.position.set(0, look.h + 0.9, 0);
    ring.visible = false;
    g.add(ring);

    const items = new THREE.Group();
    const [ix, iz] = ITEM_XZ[st.type] ?? [0, 0.1];
    items.position.set(ix, ITEM_Y[st.type] ?? look.h + 0.04, iz);
    g.add(items);

    // Rest pose of the moving part, and its current motion value (0..1, damped).
    const rest = part && { pos: part.position.clone(), rot: part.rotation.clone() };
    const doorRest = doors.map((d) => d.rotation.y);
    return {
      ...{ st, ring, items, sig: '', part, rest, k: 0, label: label.element, glow, tints },
      ...{ doors, doorRest, doorK: 0 },
    };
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

        if (v.doors.length) {
          // open while the robot works here, from just before it arrives (a take is only ACT_TIME long)
          const here = r?.cmd.station === v.st.id && (r.phase === 'act' || r.duration - r.t < 0.3);
          v.doorK = THREE.MathUtils.damp(v.doorK, here ? 1 : 0, 10, dt);
          // hinges on the right; the top door opens a bit further than the bottom one
          v.doors.forEach(
            (d, i) => (d.rotation.y = (v.doorRest[i] ?? 0) + v.doorK * (i ? 1.75 : 1.95)),
          );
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

/** Lit inside of the fridge behind its cut-out doors (measured on fridge.glb: body front at z 0.19). */
function fridgeInside(db: Db, stationId: string) {
  const g = new THREE.Group();
  const wall = new THREE.MeshStandardMaterial({
    color: 0xc9d6e3,
    emissive: 0xbfdcff,
    emissiveIntensity: 0.1,
    side: THREE.BackSide,
  });
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.52, 0.56), wall);
  box.position.set(0, 0.84, -0.09);
  g.add(box);
  const shelf = new THREE.MeshStandardMaterial({
    color: 0x8fa3b8,
    emissive: 0x000000,
    emissiveIntensity: 0.2,
  });
  for (const y of [0.42, 0.78, 1.07, 1.36]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.84, y === 1.07 ? 0.05 : 0.025, 0.54), shelf);
    s.position.set(0, y, -0.09);
    g.add(s);
  }
  // Stocked with what this fridge hands out: 4 per level, from the floor up.
  const levels = [0.09, 0.445, 0.805, 1.12, 1.385];
  db.content.items
    .filter((it) => it.source === stationId)
    .slice(0, levels.length * 4)
    .forEach((it, i) => {
      const m = makeItemMesh(it.visual[it.initial] ?? it.id);
      m.position.set(-0.3 + (i % 4) * 0.2, levels[Math.floor(i / 4)] ?? 0, -0.12);
      m.rotation.y = (i % 3) * 0.4 - 0.4;
      g.add(m);
    });
  return g;
}

/** The cut-out door is an open shell: close its back with a liner, or it is see-through when open. */
function lineDoor(door: THREE.Object3D) {
  const box = new THREE.Box3();
  door.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox!.clone();
    box.union(o === door ? bb : bb.applyMatrix4(o.matrix)); // in the door's own frame
  });
  const size = box.getSize(new THREE.Vector3());
  const liner = new THREE.Mesh(
    new THREE.BoxGeometry(size.x - 0.03, size.y - 0.03, 0.02),
    new THREE.MeshStandardMaterial({ color: 0xc9d6e3 }),
  );
  liner.position.set((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, box.min.z + 0.012);
  door.add(liner);
}
