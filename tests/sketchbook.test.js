import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Matrix4 } from 'three';
import { projectWire } from '../src/site/ui/cover-print.js';

describe('projectWire', () => {
  const view = { position: [0, 0, 10], lookAt: [0, 0, 0] };

  it('projects at depth 1, with y up, and measures the result', () => {
    // At 10 units away a point 2 across lands at 0.2.
    const wire = projectWire(new Float32Array([-2, 0, 0, 2, 4, 0]), new Matrix4(), view);
    [-0.2, 0, 0.2, 0.4].forEach((v, i) => expect(wire.points[i]).toBeCloseTo(v));
    expect(wire.x).toBeCloseTo(0);
    expect(wire.y).toBeCloseTo(0.2);
    expect(wire.w).toBeCloseTo(0.4);
    expect(wire.h).toBeCloseTo(0.4);
  });

  it("applies the model's own placement", () => {
    const world = new Matrix4().makeTranslation(1, 0, 0);
    const wire = projectWire(new Float32Array([0, 0, 0, 0, 1, 0]), world, view);
    expect(wire.x).toBeCloseTo(0.1);
  });
});

describe('spreadAt', () => {
  /** @type {(at: number) => number} */
  let spreadAt;
  beforeAll(async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    ({ spreadAt } = await import('../src/site/ui/sketchbook.js'));
  });

  it('is closed on the way in', () => {
    expect(spreadAt(0)).toBe(-1);
    expect(spreadAt(1.9)).toBe(-1);
  });

  it('goes through the four spreads in order', () => {
    expect([2.6, 3.4, 4.2, 5].map(spreadAt)).toEqual([0, 1, 2, 3]);
  });
});
