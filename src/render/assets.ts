import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { foodColor, makeFood } from './food';

// Chip colors where the food shape's first part is not the main color (the cup is white).
const COLORS: Record<string, string> = {
  cup_empty: '#dbeaff',
  cup_full_coke: '#3a1a10',
  cup_full_sprite: '#c8f0a0',
  cup_full_drpepper: '#7a1428',
};

export const colorOf = (visual: string) => COLORS[visual] ?? foodColor(visual) ?? '#ff00ff';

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
