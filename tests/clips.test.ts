import { describe, expect, it } from 'vitest';
import { clipFor, clipPose } from '../src/render/clips';
import { loadContent } from '../src/sim/content';

describe('robot action clips', () => {
  const stations = loadContent().stations;

  it('every station action has a clip, and every clip starts and ends at rest', () => {
    for (const st of stations)
      for (const a of st.actions) {
        const { clip, carry } = clipFor(a, st.type);
        for (const dur of [0.6, 3]) {
          expect(clipPose(clip, carry, 0, dur).reach).toBe(0);
          expect(clipPose(clip, carry, dur, dur).reach).toBe(0);
          expect(clipPose(clip, carry, dur / 2, dur).reach).toBe(1);
        }
      }
  });

  it('a take holds the item only after the grab, a put only before the release', () => {
    const take = clipFor('take', 'fryer');
    expect(clipPose(take.clip, take.carry, 0.1, 0.6).holding).toBe(false);
    expect(clipPose(take.clip, take.carry, 0.4, 0.6).holding).toBe(true);
    const put = clipFor('put', 'pan');
    expect(clipPose(put.clip, put.carry, 0.1, 0.6).holding).toBe(true);
    expect(clipPose(put.clip, put.carry, 0.4, 0.6).holding).toBe(false);
  });

  it('chopping moves the hand while the robot works', () => {
    const c = clipFor('put', 'cutting');
    expect(c.clip).toBe('chop_loop');
    const ys = Array.from({ length: 10 }, (_, i) => 1 + i * 0.03).map(
      (t) => clipPose(c.clip, c.carry, t, 3).right[1],
    );
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(0.03);
  });
});

describe('drive profile', () => {
  it('starts at 0, ends at 1, never goes back and has no jumps', async () => {
    const { travel } = await import('../src/render/clips');
    for (const T of [0.1, 0.5, 2, 6]) {
      expect(travel(0, T)).toBe(0);
      expect(travel(T, T)).toBe(1);
      let prev = 0;
      for (let i = 1; i <= 200; i++) {
        const k = travel((T * i) / 200, T);
        expect(k).toBeGreaterThanOrEqual(prev);
        expect(k - prev).toBeLessThan(0.03);
        prev = k;
      }
    }
  });
});
