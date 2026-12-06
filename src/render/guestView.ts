import * as THREE from 'three';
import type { State } from '../sim/state';
import { makeLabel } from './assets';

const PALETTE = [0xef4444, 0x22c55e, 0x3b82f6, 0xa855f7, 0xec4899, 0x14b8a6];

/** Guest greybox: a cylinder with a numbered label and a patience bar. */
export function createGuestViews(scene: THREE.Scene) {
  const views = new Map<number, { g: THREE.Group; label: HTMLElement }>();

  return {
    sync(s: State) {
      const alive = new Set(s.guests.map((g) => g.id));
      for (const [id, v] of views)
        if (!alive.has(id)) {
          scene.remove(v.g);
          v.g.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
          views.delete(id);
        }
      for (const guest of s.guests) {
        let v = views.get(guest.id);
        if (!v) {
          const g = new THREE.Group();
          const body = new THREE.Mesh(
            new THREE.CylinderGeometry(0.3, 0.3, 1.5, 20),
            new THREE.MeshStandardMaterial({ color: PALETTE[guest.id % PALETTE.length] }),
          );
          body.position.y = 0.75;
          g.add(body);
          const label = makeLabel('guest-label');
          label.position.y = 1.9;
          g.add(label);
          scene.add(g);
          v = { g, label: label.element };
          views.set(guest.id, v);
        }
        v.g.position.set(guest.x, 0, guest.z);
        const k = guest.patience / guest.patienceMax;
        v.label.innerHTML = `#${guest.id}<i style="--k:${k}"></i>`;
        v.label.classList.toggle('leaving', guest.phase === 'leaving');
      }
    },
  };
}
