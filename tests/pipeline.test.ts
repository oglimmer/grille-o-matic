import { describe, expect, it } from 'vitest';
import { loadPrompt, sniffExt } from '../pipeline/prompt';
import { DEFAULT_TASK, taskBody } from '../pipeline/tripo';

describe('pipeline prompts', () => {
  it.each(['style/kitchen_overview', 'style/robot', 'style/guests', 'style/props_sheet'])(
    '%s is valid',
    (id) => expect(loadPrompt(id).id).toBe(id),
  );

  it('sniffs image types', () => {
    expect(sniffExt(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe('png');
    expect(sniffExt(new Uint8Array([0xff, 0xd8, 0xff]))).toBe('jpg');
    expect(() => sniffExt(new Uint8Array([1, 2, 3]))).toThrow();
  });
});

describe('tripo taskBody', () => {
  it('uses the defaults, lets the prompt file override, drops pipeline-only keys', () => {
    expect(taskBody(undefined, 'tok')).toEqual({ ...DEFAULT_TASK, input: 'tok' });
    const b = taskBody({ mode: 'image_to_3d', face_limit: 20000, pbr: false }, 'tok');
    expect(b).toEqual({ ...DEFAULT_TASK, face_limit: 20000, pbr: false, input: 'tok' });
  });
});

describe('tripo rig cost', () => {
  it('counts the skeleton and each animation', async () => {
    const { rigCost } = await import('../pipeline/tripo');
    expect(rigCost(undefined)).toBe(0);
    expect(rigCost({ animations: ['a', 'b', 'c', 'd'] })).toBe(65);
  });
});
