import * as THREE from 'three';
import type { World } from '../sim/world';

const FOLLOW = new THREE.Vector3(0, 7.5, 6.5); // about 49° pitch
const OVERVIEW_POS = new THREE.Vector3(0, 13, 10.5);
const OVERVIEW_LOOK = new THREE.Vector3(0, 0, 0.8);

/** Smoothed follow cam, framing the station the robot works at, Tab overview, fading occluders. */
export function createCameraRig(camera: THREE.PerspectiveCamera, occluders: THREE.Mesh[]) {
  let overview = false;
  const look = new THREE.Vector3();
  const pos = new THREE.Vector3().copy(FOLLOW);
  const wantLook = new THREE.Vector3();
  const wantPos = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  const robotPoint = new THREE.Vector3();
  let first = true;

  return {
    toggleOverview() {
      overview = !overview;
    },
    /** `robotPos`: where the robot is drawn (smoother than the sim's 30 Hz position). */
    update(world: World, dt: number, robotPos: THREE.Vector3) {
      const r = world.state.robot;
      const st = r.current?.phase === 'act' ? world.db.station.get(r.current.cmd.station) : null;
      if (overview) {
        wantLook.copy(OVERVIEW_LOOK);
        wantPos.copy(OVERVIEW_POS);
      } else {
        wantLook.set(robotPos.x, 0.8, robotPos.z);
        if (st) wantLook.lerp(new THREE.Vector3(st.position[0], 0.8, st.position[2]), 0.4);
        wantPos.copy(wantLook).add(FOLLOW);
      }
      const k = first ? 1 : 1 - Math.exp(-dt * 4);
      first = false;
      look.lerp(wantLook, k);
      pos.lerp(wantPos, k);
      camera.position.copy(pos);
      camera.lookAt(look);

      // Fade stations between the camera and the robot.
      robotPoint.set(robotPos.x, 0.9, robotPos.z);
      const dir = robotPoint.clone().sub(camera.position);
      ray.set(camera.position, dir.clone().normalize());
      ray.far = dir.length();
      const hidden = new Set(ray.intersectObjects(occluders, false).map((h) => h.object));
      for (const o of occluders) {
        const m = o.material as THREE.MeshStandardMaterial;
        const want = hidden.has(o) ? 0.25 : 1;
        m.opacity += (want - m.opacity) * Math.min(1, dt * 10);
        m.depthWrite = m.opacity > 0.9;
      }
    },
  };
}
