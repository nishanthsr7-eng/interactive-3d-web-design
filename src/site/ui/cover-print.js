/**
 * The drawing printed on the sketchbook's cover: the hero's own wireframe, projected flat
 * from a fixed viewpoint. The hero camera ends its handoff at that same viewpoint
 * (see applyHeroCamera in main.js), so the live house and the print line up exactly.
 */

import { Matrix4, Vector3 } from 'three';

/**
 * Projects line segments through a camera, in units of distance at depth 1 (so they
 * do not depend on the camera's field of view or the screen's shape). y points up.
 *
 * @param {Float32Array} positions  xyz triples, two per segment, in the model's space
 * @param {Matrix4} world  the model's world matrix
 * @param {{position: number[], lookAt: number[]}} view
 */
export function projectWire(positions, world, view) {
  const eye = new Vector3().fromArray(view.position);
  const camera = new Matrix4()
    .lookAt(eye, new Vector3().fromArray(view.lookAt), new Vector3(0, 1, 0))
    .setPosition(eye);
  const m = camera.invert().multiply(world);
  const points = new Float32Array((positions.length / 3) * 2);
  const v = new Vector3();
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (let i = 0, j = 0; i < positions.length; i += 3, j += 2) {
    v.fromArray(positions, i).applyMatrix4(m);
    const x = -v.x / v.z;
    const y = -v.y / v.z;
    points[j] = x;
    points[j + 1] = y;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return { points, x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
}

/**
 * Draws a projected wire `width` across, centred on (cx, cy), in the current stroke style.
 *
 * @param {CanvasRenderingContext2D} g
 * @param {ReturnType<typeof projectWire>} wire
 */
export function drawWire(g, wire, cx, cy, width) {
  const k = width / wire.w;
  const { points: p } = wire;
  g.lineWidth = width / 820;
  g.lineCap = 'round';
  g.beginPath();
  for (let i = 0; i < p.length; i += 4) {
    g.moveTo(cx + (p[i] - wire.x) * k, cy - (p[i + 1] - wire.y) * k);
    g.lineTo(cx + (p[i + 2] - wire.x) * k, cy - (p[i + 3] - wire.y) * k);
  }
  g.stroke();
}
