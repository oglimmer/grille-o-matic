import * as THREE from 'three';

// shortcut: plain raycasting against ~21 boxes; add three-mesh-bvh when real meshes are picked (M3).
export function setupPicking(
  camera: THREE.Camera,
  dom: HTMLElement,
  volumes: THREE.Object3D[],
  onPick: (stationId: string, x: number, y: number) => void,
) {
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  dom.addEventListener('click', (e) => {
    const r = dom.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(volumes, false)[0];
    if (hit) onPick(hit.object.userData.stationId as string, e.clientX, e.clientY);
  });
}
