import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { makeFood } from './food';

// Item colors: used for the UI chips and for the box fallback when a visual has no food shape.
const COLORS: Record<string, string> = {
  bun: '#e0a85a',
  hotdog_bun: '#d89a50',
  patty_raw: '#d9707a',
  patty_cooked: '#7a4a2a',
  patty_burnt: '#1e1e1e',
  sausage_raw: '#e89090',
  sausage_cooked: '#9a4a2a',
  sausage_burnt: '#1e1e1e',
  potato: '#b8925a',
  fries_raw: '#f0e0a0',
  fries_cooked: '#f0b030',
  fries_burnt: '#2a1a10',
  lettuce_whole: '#4f9a35',
  lettuce_cut: '#86d060',
  tomato_whole: '#c02818',
  tomato_cut: '#f05a44',
  cheese_slice: '#f2d024',
  pizza_raw: '#f0d8a0',
  pizza_baked: '#e09040',
  pizza_burnt: '#2a1a10',
  soup_mix: '#c0a080',
  soup_cooked: '#d07030',
  soup_burnt: '#302010',
  cup_empty: '#dbeaff',
  cup_full_coke: '#3a1a10',
  cup_full_sprite: '#c8f0a0',
  cup_full_drpepper: '#7a1428',
  sauce_ketchup: '#d01010',
  sauce_mustard: '#e0c010',
  sauce_mayo: '#f8f4e0',
};

export const colorOf = (visual: string) => COLORS[visual] ?? '#ff00ff';

/** One item, base at y = 0: its food shape (src/render/food.ts), or a colored box when it has none. */
export function makeItemMesh(visual: string): THREE.Object3D {
  const food = makeFood(visual);
  if (food) return food;
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.07, 0.28),
    new THREE.MeshStandardMaterial({ color: colorOf(visual) }),
  );
  box.position.y = 0.035; // base at y = 0, like the food shapes
  return new THREE.Group().add(box);
}

/** A DOM label that floats at a 3D position. */
export function makeLabel(className: string, text = ''): CSS2DObject {
  const el = document.createElement('div');
  el.className = className;
  el.textContent = text;
  return new CSS2DObject(el);
}

export function disposeChildren(g: THREE.Object3D) {
  for (const c of [...g.children]) {
    g.remove(c);
    if (c instanceof THREE.Mesh) {
      c.geometry.dispose();
      (c.material as THREE.Material).dispose();
    }
  }
}
