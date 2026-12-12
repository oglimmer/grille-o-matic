import * as THREE from 'three';
import type { Station } from '../sim/content';
import { sauceAt, type Db } from '../sim/items';
import type { State } from '../sim/state';
import { progressOf } from '../sim/stations';
import { colorOf } from './assets';
import { variantColor } from './stationViews';

// Small particle effects (PLAN M4): steam on pots and pans, oil bubbles in fryers, smoke when food
// burns, a soda stream and sauce drops while the robot presses. One pooled THREE.Points per size.

type Kind = 'steam' | 'smoke' | 'bubble' | 'drop';
const KIND: Record<Kind, { big: boolean; life: number; color: number; rate: number }> = {
  steam: { big: true, life: 1.6, color: 0xffffff, rate: 6 },
  smoke: { big: true, life: 2.2, color: 0x3a3a3a, rate: 10 },
  bubble: { big: false, life: 0.45, color: 0xffffff, rate: 45 },
  drop: { big: false, life: 0.35, color: 0xffffff, rate: 40 },
};
// Where effects start, in station space (x right, y up, z front), metres; measured on the models.
const SPOT: Partial<Record<Station['type'], [number, number, number]>> = {
  pot: [0, 0.9, 0],
  pan: [0, 0.82, 0],
  fryer: [0, 0.68, 0],
  oven: [0, 1.0, 0.3],
  soda: [0, 0.81, 0.225], // on its table: 0.4 + 0.75 * [0, 0.55, 0.3] (STAND in stationViews)
  sauce: [0, 0.92, 0.2], // on its stand: 0.3 + 0.8 * [0, 0.78, 0.25] (STAND in stationViews)
};

function softDot(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function makePool(scene: THREE.Scene, size: number, max: number, map: THREE.Texture) {
  const pos = new Float32Array(max * 3);
  const col = new Float32Array(max * 4);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
  const pts = new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      size,
      map,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    }),
  );
  pts.frustumCulled = false;
  scene.add(pts);
  const vel = new Float32Array(max * 3);
  const age = new Float32Array(max).fill(Infinity);
  const life = new Float32Array(max).fill(1);
  const kind: Kind[] = new Array<Kind>(max).fill('steam');
  const rgb = new Float32Array(max * 3);
  let next = 0;
  return {
    spawn(k: Kind, p: THREE.Vector3, v: THREE.Vector3, color: number) {
      const i = next;
      next = (next + 1) % max; // shortcut: overwrites the oldest particle when the pool is full
      pos.set([p.x, p.y, p.z], i * 3);
      vel.set([v.x, v.y, v.z], i * 3);
      const c = new THREE.Color(color);
      rgb.set([c.r, c.g, c.b], i * 3);
      age[i] = 0;
      life[i] = KIND[k].life * (0.7 + Math.random() * 0.6);
      kind[i] = k;
    },
    update(dt: number) {
      for (let i = 0; i < max; i++) {
        const a = (age[i]! += dt);
        const t = a / life[i]!;
        if (t >= 1) {
          col[i * 4 + 3] = 0;
          continue;
        }
        const k = kind[i]!;
        if (k === 'drop') vel[i * 3 + 1]! -= 9.8 * dt;
        for (let j = 0; j < 3; j++) pos[i * 3 + j]! += vel[i * 3 + j]! * dt;
        col[i * 4] = rgb[i * 3]!;
        col[i * 4 + 1] = rgb[i * 3 + 1]!;
        col[i * 4 + 2] = rgb[i * 3 + 2]!;
        // Steam and smoke fade in and out; bubbles and drops just fade out.
        col[i * 4 + 3] = KIND[k].big ? Math.sin(Math.PI * t) * (k === 'smoke' ? 0.75 : 0.6) : 1 - t;
      }
      geo.attributes.position!.needsUpdate = true;
      geo.attributes.color!.needsUpdate = true;
    },
  };
}

export function createFx(scene: THREE.Scene, db: Db) {
  const map = softDot();
  const big = makePool(scene, 0.35, 500, map);
  const small = makePool(scene, 0.05, 400, map);
  const debt = new Map<string, number>(); // fractional particles owed per emitter
  const p = new THREE.Vector3();
  const v = new THREE.Vector3();
  const Y = new THREE.Vector3(0, 1, 0);

  // Soda stream: a thin cylinder under the nozzle, shown while the robot fills.
  const streams = new Map<string, THREE.Mesh>();
  for (const st of db.content.stations) {
    if (st.type !== 'soda') continue;
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 1, 8),
      new THREE.MeshStandardMaterial({
        color: variantColor(st.variant),
        transparent: true,
        opacity: 0.85,
      }),
    );
    m.visible = false;
    scene.add(m);
    streams.set(st.id, m);
  }

  const emit = (key: string, k: Kind, st: Station, spread: number, color = KIND[k].color) => {
    const local = SPOT[st.type];
    if (!local) return;
    const owed = (debt.get(key) ?? 0) + KIND[k].rate * dtNow;
    let n = Math.floor(owed);
    debt.set(key, owed - n);
    while (n-- > 0) {
      p.set(
        local[0] + (Math.random() - 0.5) * spread,
        local[1],
        local[2] + (Math.random() - 0.5) * spread,
      );
      p.applyAxisAngle(Y, st.rotationY).add(new THREE.Vector3(st.position[0], 0, st.position[2]));
      if (k === 'bubble')
        v.set((Math.random() - 0.5) * 0.2, 0.4 + Math.random() * 0.4, (Math.random() - 0.5) * 0.2);
      else if (k === 'drop') v.set((Math.random() - 0.5) * 0.1, -0.5, (Math.random() - 0.5) * 0.1);
      else
        v.set((Math.random() - 0.5) * 0.1, k === 'smoke' ? 0.5 : 0.35, (Math.random() - 0.5) * 0.1);
      (KIND[k].big ? big : small).spawn(k, p, v, color);
    }
  };
  let dtNow = 0;

  return {
    sync(s: State, dt: number) {
      dtNow = dt;
      const r = s.robot.current;
      for (const st of db.content.stations) {
        const slots = s.stations[st.id] ?? [];
        const burnt = slots.some((i) => i.state === 'burnt');
        const prog = slots[0] && progressOf(db, st.id, slots[0]);
        const smoking = burnt || (prog?.burning && prog.k > 0.6);
        if (slots.length && (st.type === 'pot' || st.type === 'pan') && !burnt)
          emit(`${st.id}/steam`, 'steam', st, 0.25);
        if (slots.length && st.type === 'fryer') emit(`${st.id}/bubble`, 'bubble', st, 0.35);
        if (smoking) emit(`${st.id}/smoke`, 'smoke', st, 0.3);

        const pressing = r?.phase === 'act' && r.cmd.station === st.id;
        if (pressing && st.type === 'sauce')
          emit(
            `${st.id}/drop`,
            'drop',
            st,
            0.02,
            new THREE.Color(colorOf(sauceAt(s, db, st.id)?.visual.portion ?? '')).getHex(),
          );
        const stream = streams.get(st.id);
        if (stream) {
          const k = pressing ? r.t / Math.max(r.duration, 1e-6) : 1;
          stream.visible = pressing && k > 0.2 && k < 0.85;
          if (stream.visible) {
            const top = SPOT.soda!;
            const len = 0.22; // nozzle to the drip tray, scaled with the model
            p.set(top[0], top[1] - len / 2, top[2]).applyAxisAngle(Y, st.rotationY);
            stream.position.set(st.position[0] + p.x, p.y, st.position[2] + p.z);
            stream.scale.y = len;
          }
        }
      }
      big.update(dt);
      small.update(dt);
    },
  };
}
