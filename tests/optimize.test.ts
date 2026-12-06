import { Document } from '@gltf-transform/core';
import { describe, expect, it } from 'vitest';
import { optimize, triangles } from '../pipeline/optimize';

/** A flat n×n grid: 2·n² triangles. */
function grid(n: number) {
  const doc = new Document();
  const pos: number[] = [];
  const idx: number[] = [];
  for (let y = 0; y <= n; y++)
    for (let x = 0; x <= n; x++) pos.push(x / n, Math.sin(x / 3) * 0.1, y / n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const a = y * (n + 1) + x;
      idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
    }
  const buf = doc.createBuffer();
  const prim = doc
    .createPrimitive()
    .setAttribute(
      'POSITION',
      doc.createAccessor().setType('VEC3').setArray(new Float32Array(pos)).setBuffer(buf),
    )
    .setIndices(
      doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(idx)).setBuffer(buf),
    );
  doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)));
  return doc;
}

describe('optimize', () => {
  it('cuts a dense mesh down to the triangle budget', async () => {
    const doc = grid(100);
    expect(triangles(doc)).toBe(20000);
    const r = await optimize(doc, 2000, 256);
    expect(r.after).toBeLessThanOrEqual(2000);
    expect(r.after).toBeGreaterThan(0);
  });
});
