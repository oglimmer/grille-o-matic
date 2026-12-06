import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { solveTwoBone } from '../src/render/ik';

function arm(l1: number, l2: number) {
  const upper = new THREE.Object3D();
  const lower = new THREE.Object3D();
  lower.position.y = -l1;
  upper.add(lower);
  const hand = new THREE.Object3D();
  hand.position.y = -l2;
  lower.add(hand);
  return { upper, lower, hand };
}

describe('two-bone IK', () => {
  const cases: [number, number, number][] = [
    [0.2, -0.3, 0.3],
    [0.4, 0.1, 0.2],
    [-0.1, -0.5, 0.1],
    [0, 0, 0.5],
    [0.3, 0.3, -0.2],
  ];
  it.each(cases)('the hand reaches (%f, %f, %f)', (x, y, z) => {
    const { upper, lower, hand } = arm(0.32, 0.32);
    const target = new THREE.Vector3(x, y, z);
    solveTwoBone(upper, lower, 0.32, 0.32, target, new THREE.Vector3(1, -0.3, -1));
    upper.updateMatrixWorld(true);
    const p = hand.getWorldPosition(new THREE.Vector3());
    expect(p.distanceTo(target)).toBeLessThan(1e-3);
  });

  it('an out-of-reach target gives a straight arm pointing at it', () => {
    const { upper, lower, hand } = arm(0.3, 0.3);
    const target = new THREE.Vector3(0, 0, 2);
    solveTwoBone(upper, lower, 0.3, 0.3, target, new THREE.Vector3(0, -1, 0));
    upper.updateMatrixWorld(true);
    const p = hand.getWorldPosition(new THREE.Vector3());
    expect(p.z).toBeCloseTo(0.6, 2);
    expect(Math.abs(p.x) + Math.abs(p.y)).toBeLessThan(0.01);
  });
});
