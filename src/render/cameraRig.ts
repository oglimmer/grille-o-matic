import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { World } from '../sim/world';

const FOLLOW = new THREE.Vector3(0, 7.5, 6.5); // about 49° pitch
const OVERVIEW_POS = new THREE.Vector3(0, 13, 10.5);
const OVERVIEW_LOOK = new THREE.Vector3(0, 0, 0.8);
const SWIVEL = Math.PI / 4; // one swivel step: the view turns 45° around the robot
const UP = new THREE.Vector3(0, 1, 0);
// Swivelled, the view frames that side wall (x ±5.4) instead of the robot, so far stations can be clicked.
const SIDE = new THREE.Vector3(3.8, 0.8, -0.8);
const SIDE_PULL = 0.8; // 1 = only the wall, 0 = only the robot
const SIDE_ZOOM = 1.2; // swivelled, the camera is 20% farther away, so the whole wall fits

/**
 * Smoothed follow cam, framing the station the robot works at, Tab overview, fading occluders.
 * Free mode: the player turns (drag), zooms (wheel) and pans (right drag) the camera.
 */
export function createCameraRig(
  camera: THREE.PerspectiveCamera,
  occluders: THREE.Mesh[],
  dom: HTMLElement,
) {
  let overview = false;
  const controls = new OrbitControls(camera, dom);
  controls.enabled = false;
  controls.enableDamping = true;
  controls.minDistance = 2;
  controls.maxDistance = 25;
  controls.maxPolarAngle = Math.PI / 2 - 0.05; // stay above the floor
  const look = new THREE.Vector3();
  const pos = new THREE.Vector3().copy(FOLLOW);
  const wantLook = new THREE.Vector3();
  const wantPos = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  const robotPoint = new THREE.Vector3();
  let first = true;
  const side = new THREE.Vector3();
  let swivel = 0; // -1 right, 0 middle, 1 left

  return {
    toggleOverview() {
      overview = !overview;
    },
    /** Follow / overview: turn the view one step left (1) or right (-1), up to 45° each side. */
    swivel(dir: 1 | -1) {
      swivel = Math.max(-1, Math.min(1, swivel + dir));
    },
    /** Free-camera turn / zoom / pan speed (settings). */
    setSpeed(k: number) {
      controls.rotateSpeed = controls.zoomSpeed = controls.panSpeed = k;
    },
    get free() {
      return controls.enabled;
    },
    /** Free camera on/off. It starts from the current view; leaving it glides back to follow. */
    setFree(on: boolean) {
      controls.enabled = on;
      if (on) controls.target.copy(look);
      else {
        pos.copy(camera.position);
        look.copy(controls.target);
      }
    },
    /** `robotPos`: where the robot is drawn (smoother than the sim's 30 Hz position). */
    update(world: World, dt: number, robotPos: THREE.Vector3) {
      const r = world.state.robot;
      const st = r.current?.phase === 'act' ? world.db.station.get(r.current.cmd.station) : null;
      if (controls.enabled) controls.update();
      else if (overview) {
        wantLook.copy(OVERVIEW_LOOK);
        wantPos
          .copy(OVERVIEW_POS)
          .sub(OVERVIEW_LOOK)
          .applyAxisAngle(UP, swivel * SWIVEL)
          .add(OVERVIEW_LOOK);
      } else {
        wantLook.set(robotPos.x, 0.8, robotPos.z);
        if (st) wantLook.lerp(new THREE.Vector3(st.position[0], 0.8, st.position[2]), 0.4);
        if (swivel) wantLook.lerp(side.set(-swivel * SIDE.x, SIDE.y, SIDE.z), SIDE_PULL);
        wantPos
          .copy(FOLLOW)
          .applyAxisAngle(UP, swivel * SWIVEL)
          .multiplyScalar(swivel ? SIDE_ZOOM : 1)
          .add(wantLook);
      }
      if (!controls.enabled) {
        const k = first ? 1 : 1 - Math.exp(-dt * 4);
        first = false;
        look.lerp(wantLook, k);
        pos.lerp(wantPos, k);
        camera.position.copy(pos);
        camera.lookAt(look);
      }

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
