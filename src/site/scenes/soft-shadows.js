/**
 * Area-light shadows (percentage-closer soft shadows): crisp where an object touches
 * the surface, softening with distance from it, as a real softbox's do. Replaces three's
 * fixed-width PCF filter for spot lights.
 *
 * A light opts in through its shadow settings:
 *   light.shadow.radius       the size of the light itself: size / (2 * tan(light.angle))
 *   light.shadow.camera       near/far must be SHADOW_NEAR / SHADOW_FAR
 * and the renderer has to use THREE.PCFShadowMap. Call once, before any compile.
 */

import * as THREE from 'three';

export const SHADOW_NEAR = 3;
export const SHADOW_FAR = 12;

const FILTER = /* glsl */ `
  const float SH_N = ${SHADOW_NEAR.toFixed(2)};
  const float SH_F = ${SHADOW_FAR.toFixed(2)};
  const float SH_TALLEST = 0.8; // how far above a surface a blocker is looked for
  float shEye(float d) { return SH_N * SH_F / (SH_F - d * (SH_F - SH_N)); }
  vec2 shDisk(float i, float n, float phi) {
    float a = i * 2.39996323 + phi;
    return sqrt((i + 0.5) / n) * vec2(cos(a), sin(a));
  }
  float shDepth(sampler2D map, vec2 uv) { return unpackRGBAToDepth(texture2DLodEXT(map, uv, 0.0)); }

  float areaShadow(sampler2D map, float lamp, vec3 c) {
    // The surface's own slope in the map, so a wide filter never shadows itself.
    vec3 dx = dFdx(c), dy = dFdy(c);
    float det = dx.x * dy.y - dx.y * dy.x;
    vec2 slope = abs(det) > 1e-12
      ? vec2(dy.y * dx.z - dx.y * dy.z, dx.x * dy.z - dy.x * dx.z) / det : vec2(0.0);
    slope = clamp(slope, -0.6, 0.6);
    float phi = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float zr = shEye(c.z);

    float reach = lamp * SH_TALLEST / (max(zr - SH_TALLEST, 0.5) * zr);
    float sum = 0.0, n = 0.0;
    for (int i = 0; i < 10; i++) {
      vec2 o = shDisk(float(i), 10.0, phi) * reach;
      float d = shDepth(map, c.xy + o);
      if (d < c.z + dot(o, slope)) { sum += shEye(d); n += 1.0; }
    }
    if (n < 0.5) return 1.0;

    float zb = sum / n;
    float width = clamp(lamp * (zr - zb) / (zb * zr), 0.0012, reach);
    float lit = 0.0;
    for (int i = 0; i < 20; i++) {
      vec2 o = shDisk(float(i), 20.0, phi) * width;
      lit += step(c.z + dot(o, slope), shDepth(map, c.xy + o));
    }
    return lit / 20.0;
  }
`;

let installed = false;
export function installSoftShadows() {
  if (installed) return;
  installed = true;
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  const pcf = '#if defined( SHADOWMAP_TYPE_PCF )';
  if (!chunk.includes(pcf) || !chunk.includes('float getShadow('))
    throw new Error('soft-shadows: three.js changed its shadow chunk');
  THREE.ShaderChunk.shadowmap_pars_fragment = chunk
    .replace('float getShadow(', () => `${FILTER}\n\tfloat getShadow(`)
    .replace(
      pcf,
      () =>
        `${pcf}\n\t\t\tshadow = areaShadow( shadowMap, shadowRadius, shadowCoord.xyz );\n\t\t#elif 0`
    );
}
