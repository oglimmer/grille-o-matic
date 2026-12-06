import * as THREE from 'three';

// shortcut: plain raycasting against ~21 boxes; add three-mesh-bvh when real meshes are picked (M3).
export function setupPicking(
  camera: THREE.Camera,
  dom: HTMLElement,
  volumes: THREE.Object3D[],
  onPick: (stationId: string, x: number, y: number) => void,
  onFloor?: (x: number, z: number) => void,
) {
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPoint = new THREE.Vector3();
  // A drag turns the free camera; only a click without movement picks.
  let down = { x: 0, y: 0 };
  dom.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
  dom.addEventListener('click', (e) => {
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
    const r = dom.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(volumes, false)[0];
    if (hit) onPick(hit.object.userData.stationId as string, e.clientX, e.clientY);
    else if (onFloor && ray.ray.intersectPlane(floor, hitPoint)) onFloor(hitPoint.x, hitPoint.z);
  });
}
