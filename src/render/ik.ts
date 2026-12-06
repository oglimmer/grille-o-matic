import * as THREE from 'three';

const DOWN = new THREE.Vector3(0, -1, 0);
const _t = new THREE.Vector3();
const _u = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();

/**
 * Analytic two-bone IK. Both bones point down (-Y) at rest; `upper` is the shoulder joint, `lower`
 * the elbow joint (a child of upper, `l1` below it). `target` is in the shoulder's parent space,
 * relative to the shoulder. `pole` is where the elbow should point (same space).
 * Writes upper.quaternion and lower.quaternion. Out-of-reach targets give a straight arm toward them.
 */
export function solveTwoBone(
  upper: THREE.Object3D,
  lower: THREE.Object3D,
  l1: number,
  l2: number,
  target: THREE.Vector3,
  pole: THREE.Vector3,
) {
  const d = THREE.MathUtils.clamp(target.length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-4);
  const dir = _t.copy(target).normalize();
  // Bend axis: perpendicular to the reach direction and the pole.
  _n.crossVectors(dir, pole);
  if (_n.lengthSq() < 1e-8) _n.crossVectors(dir, new THREE.Vector3(1, 0, 0));
  _n.normalize();
  const a = Math.acos(THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  const b = Math.acos(THREE.MathUtils.clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
  // Upper bone: the reach direction turned by `a` toward the pole side.
  _u.copy(dir).applyAxisAngle(_n, -a);
  upper.quaternion.setFromUnitVectors(DOWN, _u);
  // Make the upper bone's twist keep the bend axis: rotate about the bone so local X maps to _n.
  const localN = _n.clone().applyQuaternion(_q.copy(upper.quaternion).invert());
  const twist = Math.atan2(-localN.z, localN.x);
  upper.quaternion.multiply(_q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), twist));
  // Elbow: bend by (pi - b) about local X (now the bend axis).
  lower.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI - b);
}
