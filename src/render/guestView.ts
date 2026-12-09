import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { SEATS } from '../sim/guests';
import type { Guest, State } from '../sim/state';
import { makeLabel } from './assets';
import type { Models } from './models';

const PALETTE = [0xef4444, 0x22c55e, 0x3b82f6, 0xa855f7, 0xec4899, 0x14b8a6];
/** Guest models (Tripo, rigged + animated, see `rig:` in the prompt files) and their heights in metres. */
const GUESTS: [id: string, height: number][] = [
  ['guest_office', 1.75],
  ['guest_kid', 1.2],
  ['guest_elder', 1.6],
  ['guest_worker', 1.75],
];
/** Speech bubble icons: one emoji per dish, a coloured dot per sauce or soda flavour. */
const ICON: Record<string, string> = {
  roastbeef_broetchen: '🥪',
  schinken_kaese_broetchen: '🥪',
  ei_zwiebel_broetchen: '🥪',
  kaese_broetchen: '🥪',
  gesund_broetchen: '🥪',
  olis_brunch: '🥪',
  frites_mayo: '🍟',
  spiesschen_burger: '🍔',
  hamburger_einfach: '🍔',
  olis_burger: '🍔',
  hotdog: '🌭',
  huehnerkeule: '🍗',
  halbes_haehnchen: '🍗',
  bratfisch: '🐟',
  olis_teller: '🍖',
  pizza: '🍕',
  omelett: '🍳',
  zunge: '🥩',
  frikandeau: '🥩',
  olis_filet: '🥩',
  kotelett: '🥩',
  tbone: '🥩',
  herzhaftes_dinner: '🥩',
};
const DOT: Record<string, string> = {
  ketchup: '#d01010',
  senf: '#e0c010',
  mayo: '#f8f4e0',
  soda_coke: '#3a1a10',
  soda_sprite: '#5fcf5f',
  soda_drpepper: '#7a1428',
};
const dot = (id: string) => `<s style="background:${DOT[id] ?? '#999'}"></s>`;
export function bubbleHtml(order: Guest['order']): string {
  const dishes = order.dishes.map((d) => `${ICON[d.recipe] ?? '🍽️'}${d.extras.map(dot).join('')}`);
  if (order.drink) dishes.push(`🥤${dot(order.drink)}`);
  return dishes.map((d) => `<span>${d}</span>`).join('');
}
const FADE = 0.3;
const SIT_BACK = -0.3; // m, see the sit clip note below // s, crossfade between clips
const IMPATIENT = 0.35; // patience share below which the guest plays `wait`

type View = {
  g: THREE.Group;
  body: THREE.Object3D;
  label: HTMLElement;
  mixer?: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  clip: string;
  heading: number;
  html: string;
};

/** Guests: animated models (box fallback), a numbered label with a patience bar. */
export function createGuestViews(scene: THREE.Scene, models: Models) {
  const views = new Map<number, View>();
  const available = GUESTS.filter(([id]) => models.has(id));

  function make(guest: Guest): View {
    const g = new THREE.Group();
    scene.add(g);
    const pick = available[guest.id % Math.max(available.length, 1)];
    const src = pick && models.get(pick[0]);
    const actions = new Map<string, THREE.AnimationAction>();
    let body: THREE.Object3D;
    let mixer: THREE.AnimationMixer | undefined;
    let height = 1.5;
    if (pick && src) {
      height = pick[1];
      body = cloneSkinned(src);
      body.scale.setScalar(height); // the model is 1 m tall (Tripo normalizes)
      body.rotation.y = -Math.PI / 2; // Tripo faces +X; the game's front is +Z
      mixer = new THREE.AnimationMixer(body);
      for (const c of src.animations) actions.set(c.name, mixer.clipAction(c));
    } else {
      body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.3, 0.3, 1.5, 20),
        new THREE.MeshStandardMaterial({ color: PALETTE[guest.id % PALETTE.length] }),
      );
      body.position.y = 0.75;
    }
    g.add(body);
    const label = makeLabel('guest-label');
    label.position.y = height + 0.25;
    g.add(label);
    g.position.set(guest.x, 0, guest.z);
    return { g, body, label: label.element, mixer, actions, clip: '', heading: Math.PI, html: '' };
  }

  function play(v: View, name: string) {
    if (v.clip === name) return;
    const next = v.actions.get(name) ?? v.actions.get('idle');
    if (!next) return;
    next.reset().fadeIn(FADE).play();
    v.actions.get(v.clip)?.fadeOut(FADE);
    v.clip = name;
  }

  const target = new THREE.Vector3();
  return {
    sync(s: State, dt: number) {
      const alive = new Set(s.guests.map((g) => g.id));
      for (const [id, v] of views)
        if (!alive.has(id)) {
          scene.remove(v.g);
          v.mixer?.stopAllAction();
          // Geometry and textures are shared with the loaded model: only the fallback owns its own.
          if (!v.mixer) v.g.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
          views.delete(id);
        }
      for (const guest of s.guests) {
        let v = views.get(guest.id);
        if (!v) views.set(guest.id, (v = make(guest)));
        // The sim moves guests in 30 Hz steps; glide after it so the walk looks smooth.
        target.set(guest.x, 0, guest.z);
        const dist = v.g.position.distanceTo(target);
        const moving = dist > 0.02;
        if (moving) {
          v.heading = Math.atan2(target.x - v.g.position.x, target.z - v.g.position.z);
          v.g.position.lerp(target, 1 - Math.exp(-dt * 12));
        } else if (guest.phase === 'waiting')
          v.heading = Math.PI; // face the kitchen
        else if (guest.phase === 'eating') v.heading = SEATS[guest.seat ?? -1]?.facing ?? v.heading;
        const d = Math.atan2(
          Math.sin(v.heading - v.g.rotation.y),
          Math.cos(v.heading - v.g.rotation.y),
        );
        v.g.rotation.y += d * Math.min(1, dt * 8);

        const k = guest.patience / guest.patienceMax;
        play(
          v,
          moving
            ? 'walk'
            : guest.phase === 'eating'
              ? 'sit'
              : guest.phase === 'waiting' && k < IMPATIENT
                ? 'wait'
                : 'idle',
        );
        // Tripo's sit clip leans the body forward; move it back onto the chair while eating.
        if (v.mixer)
          v.body.position.z = THREE.MathUtils.damp(
            v.body.position.z,
            guest.phase === 'eating' ? SIT_BACK : 0,
            6,
            dt,
          );
        v.mixer?.update(dt);

        const html =
          guest.phase === 'waiting'
            ? `<b class="bubble">${bubbleHtml(guest.order)}</b>#${guest.id}<i style="--k:${k}"></i>`
            : guest.phase === 'eating'
              ? '<b class="bubble">😋</b>'
              : `#${guest.id}`;
        if (v.html !== html) v.label.innerHTML = v.html = html;
        v.label.classList.toggle('leaving', guest.phase === 'leaving');
      }
    },
  };
}
