import * as THREE from 'three';
import type { Db } from '../sim/items';
import { visualOf } from '../sim/items';
import { holderOf } from '../sim/robot';
import type { ItemInst, State } from '../sim/state';
import { clipFor, clipPose, travel } from './clips';
import { disposeChildren, makeItemMesh, makeLabel } from './assets';
import { solveTwoBone } from './ik';
import { cloneModel, type Models } from './models';

// Points on the robot_body model (measured from assets/models/robot_body.glb, metres, +Z = front).
const NECK = new THREE.Vector3(0, 1.0, -0.05);
const SHOULDER_X = 0.34;
const SHOULDER = new THREE.Vector3(0, 0.85, -0.02);
const TRAY = new THREE.Vector3(0, 0.665, 0.33);
const L1 = 0.32; // upper arm
const L2 = 0.3; // forearm (to the gripper)
const TURN_SPEED = 9; // rad/s, visual heading catching up with the sim's
const HEAD_YAW_MAX = 1.1;

const CREAM = 0xeadbc8;
const ORANGE = 0xf28c38;
const STEEL = 0x8a8580;

const dampAngle = (from: number, to: number, k: number) => {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + d * k;
};

function makeArm(mat: (c: number) => THREE.Material) {
  const capsule = (len: number, r: number, color: number) => {
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len - 2 * r, 4, 10), mat(color));
    m.position.y = -len / 2;
    return m;
  };
  const upper = new THREE.Group();
  upper.add(new THREE.Mesh(new THREE.SphereGeometry(0.065, 14, 10), mat(STEEL)));
  upper.add(capsule(L1, 0.05, CREAM));
  const lower = new THREE.Group();
  lower.position.y = -L1;
  upper.add(lower);
  lower.add(new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8), mat(STEEL)));
  lower.add(capsule(L2 - 0.06, 0.047, ORANGE));
  // Gripper: a small palm and two fingers that open and close.
  const hand = new THREE.Group();
  hand.position.y = -L2 + 0.04;
  lower.add(hand);
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.04, 0.06), mat(STEEL));
  hand.add(palm);
  const fingers = [-1, 1].map((side) => {
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.07, 0.04), mat(STEEL));
    f.position.set(side * 0.035, -0.05, 0);
    hand.add(f);
    return f;
  });
  return {
    upper,
    lower,
    hand,
    target: new THREE.Vector3(),
    setGrip(open: number) {
      fingers.forEach((f, i) => (f.position.x = (i ? 1 : -1) * (0.02 + 0.025 * open)));
    },
  };
}

/** The robot: Tripo body and head (box fallback), procedural arms with two-bone IK. */
export function createRobotView(scene: THREE.Scene, db: Db, models: Models) {
  const mat = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.45 });
  const root = new THREE.Group();
  scene.add(root);
  // Chassis carries everything that leans and bobs.
  const chassis = new THREE.Group();
  root.add(chassis);

  const bodyModel = models.get('robot_body');
  if (bodyModel) chassis.add(cloneModel(bodyModel).root);
  else {
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.33, 0.35, 8, 16), mat(ORANGE));
    body.position.y = 0.5;
    chassis.add(body);
  }

  const neck = new THREE.Group();
  neck.position.copy(NECK);
  chassis.add(neck);
  const headModel = models.get('robot_head');
  if (headModel) neck.add(cloneModel(headModel).root);
  else {
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.38, 0.36), mat(CREAM));
    head.position.y = 0.2;
    neck.add(head);
  }

  const arms = [-1, 1].map((side) => {
    const a = makeArm(mat);
    a.upper.position.set(side * SHOULDER_X, SHOULDER.y, SHOULDER.z);
    chassis.add(a.upper);
    return { ...a, side };
  });

  const fridgeLabel = makeLabel('robot-label');
  fridgeLabel.position.set(0, 1.15, -0.45);
  root.add(fridgeLabel);

  const tray = new THREE.Group();
  tray.position.copy(TRAY);
  chassis.add(tray);
  let sig = '';
  // The item in the right gripper (rebuilt when its look changes).
  const held = new THREE.Group();
  held.position.set(0, -0.13, 0);
  arms[1]!.hand.add(held);
  let heldSig = '';
  const qTmp = new THREE.Quaternion();

  let heading: number | null = null;
  const lastPos = new THREE.Vector3();
  const glide = new THREE.Vector3();
  const speedCap = 6; // m/s; a bigger jump between frames is a pop
  let lastSpeed = 0;
  let headYaw = 0;
  let time = 0;
  const lookAt = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const pole = new THREE.Vector3();

  return {
    root,
    /** `lag`: seconds since the last sim step (World.lag), so motion is smooth between steps. */
    sync(s: State, dt: number, lag = 0) {
      time += dt;
      const r = s.robot;
      // Drive: the sim moves at constant speed; draw it speeding up and slowing down (same arrival time).
      const run = r.current;
      if (run?.phase === 'walk' && run.duration > 0) {
        const k = travel(Math.min(run.t + lag, run.duration), run.duration);
        root.position.set(
          run.from[0] + (run.to[0] - run.from[0]) * k,
          0,
          run.from[1] + (run.to[1] - run.from[1]) * k,
        );
      } else root.position.set(r.x, 0, r.z);
      // Never pop: when a new target starts mid-drive (free mode), glide from where the robot was drawn.
      if (lastPos.lengthSq() > 0 && lastPos.distanceTo(root.position) > 0.05 + speedCap * dt)
        glide.copy(lastPos).sub(root.position);
      glide.multiplyScalar(Math.exp(-dt * 8));
      root.position.add(glide);
      const speed = dt > 0 ? lastPos.distanceTo(root.position) / dt : 0;
      const accel = dt > 0 ? (speed - lastSpeed) / dt : 0;
      lastPos.copy(root.position);
      lastSpeed = speed;

      // Smooth turning (the sim snaps its heading); lean into the turn.
      const prev = heading ?? r.heading;
      heading = dampAngle(prev, r.heading, Math.min(1, dt * TURN_SPEED));
      root.rotation.y = heading;
      const turnRate =
        dt > 0 ? Math.atan2(Math.sin(heading - prev), Math.cos(heading - prev)) / dt : 0;
      const walking = r.current?.phase === 'walk' && r.current.duration > 0;
      chassis.rotation.z = THREE.MathUtils.damp(
        chassis.rotation.z,
        THREE.MathUtils.clamp(turnRate * 0.04, -0.12, 0.12),
        8,
        dt,
      );
      // Tip forward when speeding up, back when braking, a little forward while cruising.
      const pitch = (walking ? 0.03 : 0) + THREE.MathUtils.clamp(accel * 0.01, -0.08, 0.08);
      chassis.rotation.x = THREE.MathUtils.damp(chassis.rotation.x, pitch, 8, dt);
      chassis.position.y = walking ? Math.sin(time * 8) * 0.003 : Math.sin(time * 2.2) * 0.006;

      // Head: look at the station of the running command, else straight ahead.
      const st = r.current && db.content.stations.find((x) => x.id === r.current!.cmd.station);
      let want = Math.sin(time * 0.7) * 0.15;
      if (st) {
        lookAt.set(st.interactPoint[0], st.interactPoint[1], st.interactPoint[2]);
        chassis.worldToLocal(tmp.copy(lookAt));
        want = THREE.MathUtils.clamp(Math.atan2(tmp.x, tmp.z), -HEAD_YAW_MAX, HEAD_YAW_MAX);
      }
      headYaw = THREE.MathUtils.damp(headYaw, want, 6, dt);
      neck.rotation.y = headYaw;

      // Arms: rest beside the tray; at a station, play the action's clip (src/render/clips.ts).
      const act = r.current?.phase === 'act' && st ? r.current : null;
      const c = act && st ? clipFor(act.cmd.action, st.type) : null;
      const pose =
        c && act
          ? clipPose(c.clip, c.carry, Math.min(act.t + lag, act.duration), act.duration)
          : null;
      chassis.updateMatrixWorld(true);
      for (const a of arms) {
        const rest = tmp.set(a.side * 0.4, 0.4 + Math.sin(time * 2.2 + a.side) * 0.01, 0.12);
        const moves = pose && st && (a.side > 0 || pose.both);
        if (moves) {
          const goal = chassis.worldToLocal(
            lookAt.set(st.interactPoint[0], st.interactPoint[1] + 0.05, st.interactPoint[2]),
          );
          const off = a.side > 0 ? pose.right : pose.left;
          goal.x += a.side * 0.12 + off[0];
          goal.y += off[1];
          goal.z += off[2];
          rest.lerp(goal, pose.reach);
        }
        a.target.copy(rest).sub(a.upper.position);
        pole.set(a.side * 0.6, -0.2, -1);
        solveTwoBone(a.upper, a.lower, L1, L2, a.target, pole);
        a.setGrip(moves ? pose.grip : 0.6);
      }

      // What is in the gripper: for a put the item leaves the tray, for a take it comes from the station.
      let inHand: ItemInst | undefined;
      if (act && st && c && pose?.holding) {
        const uid = act.cmd.uid;
        if (c.carry === 'out') inHand = holderOf(s, uid)?.find((i) => i.uid === uid);
        else if (act.cmd.item) {
          const def = db.item.get(act.cmd.item);
          if (def) inHand = { uid: -1, id: def.id, state: def.initial, timer: 0, leftAt: null };
        } else inHand = s.stations[st.id]?.find((i) => i.uid === uid);
      }
      const hv = inHand ? visualOf(db, inHand) : '';
      if (hv !== heldSig) {
        heldSig = hv;
        disposeChildren(held);
        if (hv) held.add(makeItemMesh(hv));
      }
      // Keep the held item upright whatever the arm angle.
      if (hv) {
        root.updateMatrixWorld(true);
        held.quaternion
          .copy(held.parent!.getWorldQuaternion(qTmp).invert())
          .multiply(root.quaternion);
      }
      // shortcut: during a take the item also stays on the station until the action ends.
      const hideUid = c?.carry === 'out' && inHand ? inHand.uid : -1;

      fridgeLabel.element.textContent = `❄ ${r.fridge.length}/${db.content.robot.miniFridgeSize}`;

      const t = r.tray;
      const next = t
        ? `${t.glass.state}|${hideUid}|${t.stack.map((i) => `${i.uid}:${i.state}`).join()}`
        : '';
      if (next === sig) return;
      sig = next;
      disposeChildren(tray);
      if (!t) return;
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.03, 0.36), mat(0xd9534f));
      tray.add(board);
      t.stack
        .filter((it) => it.uid !== hideUid)
        .forEach((it, i) => {
          const m = makeItemMesh(visualOf(db, it));
          m.position.set(-0.07, 0.015 + i * 0.075, 0);
          tray.add(m);
        });
      const glass = makeItemMesh(visualOf(db, t.glass));
      glass.position.set(0.17, 0.015, 0);
      tray.add(glass);
    },
  };
}
