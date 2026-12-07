// Procedural action clips for the robot arms (PLAN M4). Pure maths, no three.js.
// A clip gives, for a time t in an action of `dur` seconds, how far the arms reach to the station,
// how the right hand moves around the reach point, the gripper opening and if an item is in the hand.
import type { Station } from '../sim/content';
import type { Action } from '../sim/state';

type StationType = Station['type'];

export type Clip =
  | 'reach_grab'
  | 'place'
  | 'chop_loop'
  | 'wash_loop'
  | 'stir_loop'
  | 'press_dispenser'
  | 'open_door'
  | 'toss'
  | 'push_tray';

/** How the held item behaves: 'in' appears at the grab, 'out' is held until the release. */
export type Carry = 'in' | 'out' | null;

export function clipFor(action: Action, type: StationType): { clip: Clip; carry: Carry } {
  if (action === 'fill' || action === 'toggle') return { clip: 'press_dispenser', carry: null };
  if (action === 'serve') return { clip: 'push_tray', carry: null };
  if (action === 'clear') return { clip: 'toss', carry: null };
  if (action === 'take') {
    if (type === 'sauce') return { clip: 'press_dispenser', carry: null };
    if (type === 'tray_dispenser') return { clip: 'push_tray', carry: null };
    if (type === 'oven') return { clip: 'open_door', carry: 'in' };
    return { clip: 'reach_grab', carry: 'in' };
  }
  // put
  const clip: Clip =
    type === 'trash'
      ? 'toss'
      : type === 'cutting'
        ? 'chop_loop'
        : type === 'wash'
          ? 'wash_loop'
          : type === 'pot'
            ? 'stir_loop'
            : type === 'oven'
              ? 'open_door'
              : 'place';
  return { clip, carry: 'out' };
}

export interface Pose {
  /** 0 = arms at rest, 1 = hands at the station's interact point. */
  reach: number;
  /** Right / left hand offset from the reach point, robot space (x right, y up, z front), metres. */
  right: [number, number, number];
  left: [number, number, number];
  /** Does the left arm reach too? */
  both: boolean;
  /** Gripper opening, 0 closed .. 1 open. */
  grip: number;
  /** Is the carried item in the right gripper now? */
  holding: boolean;
}

const smooth = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

/** The pose at time t of a `dur`-second action. Reach out and back each take at most 0.25 s. */
export function clipPose(clip: Clip, carry: Carry, t: number, dur: number): Pose {
  const edge = Math.min(0.25, dur * 0.4);
  const reach = smooth(Math.min(t / edge, (dur - t) / edge));
  const arrived = t >= edge; // the hand is at the station
  const work = Math.max(0, t - edge); // seconds since arriving
  const pose: Pose = {
    reach,
    right: [0, 0, 0],
    left: [0, 0, 0],
    both: false,
    grip: 0,
    holding: carry === 'in' ? arrived : carry === 'out' ? !arrived : false,
  };
  // Grab opens the hand on the way out and closes it at the station; release does the opposite.
  pose.grip = carry === 'in' ? (arrived ? 0 : 1) : carry === 'out' ? (arrived ? 1 : 0) : 0.2;

  switch (clip) {
    case 'chop_loop':
      if (arrived) pose.right[1] = Math.abs(Math.sin(work * 14)) * 0.09;
      pose.grip = 0; // holds the knife
      break;
    case 'wash_loop':
      pose.both = true;
      pose.right = [Math.sin(work * 10) * 0.05, 0, Math.cos(work * 10) * 0.04];
      pose.left = [Math.sin(work * 10 + Math.PI) * 0.05, 0, Math.cos(work * 10 + Math.PI) * 0.04];
      break;
    case 'stir_loop':
      if (arrived) pose.right = [Math.cos(work * 18) * 0.05, 0.05, Math.sin(work * 18) * 0.05];
      break;
    case 'press_dispenser':
      pose.right[1] =
        0.05 - Math.sin(Math.PI * Math.min(1, work / Math.max(dur - 2 * edge, 0.1))) * 0.08;
      pose.grip = 0;
      break;
    case 'open_door':
      // Hand to the door handle (low), pull it toward the robot, then into the oven.
      pose.right = [
        0,
        -0.3 + 0.25 * smooth(work / 0.15),
        -0.12 * Math.sin(Math.PI * smooth(t / dur)),
      ];
      break;
    case 'toss':
      pose.right[1] = 0.15 * Math.sin(Math.PI * smooth(t / dur));
      pose.grip = carry === 'out' && t > dur / 2 ? 1 : pose.grip;
      pose.holding = carry === 'out' && t < dur / 2;
      break;
    case 'push_tray':
      pose.both = true;
      pose.right[1] = pose.left[1] = -0.1;
      pose.grip = 0.6;
      break;
  }
  return pose;
}

/**
 * Drive profile: the share of the way done after t of a T-second drive. Speeds up and slows down
 * over at most 0.25 s each, so the robot arrives at the same time as the sim says, without a jolt.
 */
export function travel(t: number, T: number): number {
  if (T <= 0 || t >= T) return 1;
  if (t <= 0) return 0;
  const ramp = Math.min(0.25, T / 2);
  const v = 1 / (T - ramp);
  if (t < ramp) return (0.5 * v * t * t) / ramp;
  if (t > T - ramp) return 1 - (0.5 * v * (T - t) ** 2) / ramp;
  return v * (t - ramp / 2);
}
