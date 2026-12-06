import * as THREE from 'three';

// shortcut: plain raycasting; each mesh's bounding sphere filters first, so only the few meshes under
// the mouse are tested per triangle. Add three-mesh-bvh if pointermove ever shows up in a profile.
export function setupPicking(
  camera: THREE.Camera,
  dom: HTMLElement,
  /** Tried in order: the first tier with a hit wins (exact meshes, then margin boxes). */
  tiers: THREE.Object3D[][],
  onPick: (stationId: string, x: number, y: number) => void,
  onFloor?: (x: number, z: number) => void,
  onHover?: (stationId: string | null) => void,
) {
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPoint = new THREE.Vector3();
  // A drag turns the free camera; only a click without movement picks.
  let down = { x: 0, y: 0 };
  dom.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
  const cast = (e: MouseEvent) => {
    const r = dom.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    for (const t of tiers) {
      const hit = ray.intersectObjects(t, false)[0];
      if (hit) return hit;
    }
    return undefined;
  };
  // Hover: glow + hand cursor on the station that a click would pick.
  let hovered: string | null = null;
  const hover = (id: string | null) => {
    if (id === hovered) return;
    hovered = id;
    dom.style.cursor = id ? 'pointer' : '';
    onHover?.(id);
  };
  dom.addEventListener('pointermove', (e) => {
    if (e.buttons) return; // dragging the camera
    hover((cast(e)?.object.userData.stationId as string | undefined) ?? null);
  });
  dom.addEventListener('pointerleave', () => hover(null));
  dom.addEventListener('click', (e) => {
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
    const hit = cast(e);
    if (hit) onPick(hit.object.userData.stationId as string, e.clientX, e.clientY);
    else if (onFloor && ray.ray.intersectPlane(floor, hitPoint)) onFloor(hitPoint.x, hitPoint.z);
  });
}
