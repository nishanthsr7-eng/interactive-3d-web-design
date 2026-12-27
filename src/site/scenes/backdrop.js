/**
 * Hero backdrop layers.
 *
 * Purely additive: everything here is a new act registered through the
 * existing stage API (registerAct / setActActive), parented in the same local
 * space as the hero group, and drawn with additive blending so it can only
 * ever add light behind or around the wireframe. No existing module is
 * modified. The act follows the hero's own opacity, so it fades out with the
 * model during the sketchbook hand-off for free.
 *
 * Layers (each independently toggleable via `backdrop.set(name, on)`):
 *   nebula    slow fbm crimson clouds in the upper sky
 *   horizon   breathing glow band where the grid fades out
 *   shafts    light rays fanning down from above the model
 *   spot      soft light that follows the cursor
 *   pulse     survey rings expanding across the floor from the house
 *   scan      laser line sweeping the floor, lighting grid lines in its wake
 *   blueprint dimension lines + survey circle that draw on, hold, fade, loop
 *   skyline   distant wireframe city on the horizon with blinking beacons
 *   reflect   faint mirrored wireframe under the floor, like polished stone
 *   vignette  DOM overlay that pulls the corners down (the only darkening layer)
 */

import * as THREE from 'three';
import { stage, registerAct, setActActive } from '../core/stage.js';

const ROSE = 0xde4758; // --red, main.css
const GRID_Y = -0.15; // hero-model.js buildGrid()

/* ── Shared GLSL ──────────────────────────────────────────────────────── */

const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
    return v;
  }
`;

// Additive output in the same shape as the grid: colour + alpha, so with
// SRC_ALPHA/ONE blending the result adds exactly `col` onto the frame.
const EMIT = /* glsl */ `
  vec4 emit(vec3 col, float k) {
    float a = clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0);
    return vec4(col / max(a, 1e-4), a * k);
  }
`;

/* ── Sky: one full-screen quad behind everything ─────────────────────── */

const skyVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.9999, 1.0); // clip space, ignores camera
  }
`;

const skyFragment = /* glsl */ `
  uniform float uTime, uAspect, uOpacity;
  uniform float uNebula, uHorizon, uShafts, uSpot;
  uniform float uHorizonY;
  uniform vec2 uSun, uPointer;
  uniform vec3 uColor;
  varying vec2 vUv;
  ${NOISE}
  ${EMIT}

  void main() {
    vec2 p = vec2(vUv.x * uAspect, vUv.y);
    vec3 col = vec3(0.0);

    if (uNebula > 0.0) {
      float n = fbm(p * 1.4 + vec2(uTime * 0.010, -uTime * 0.006));
      float n2 = fbm(p * 2.8 - vec2(uTime * 0.016, 0.0) + n * 1.6);
      float cloud = smoothstep(0.42, 0.95, n * 0.55 + n2 * 0.6);
      // Kept off the copy: weighted to the upper right, away from the scrim.
      float mask = smoothstep(0.30, 1.0, vUv.y) * (0.25 + 0.75 * smoothstep(0.25, 0.95, vUv.x));
      col += uColor * cloud * mask * 0.20 * uNebula;
    }

    if (uHorizon > 0.0) {
      float dy = vUv.y - uHorizonY;
      float band = exp(-dy * dy * (dy > 0.0 ? 70.0 : 220.0));
      float breathe = 0.82 + 0.18 * sin(uTime * 0.45);
      float shimmer = 0.85 + 0.15 * fbm(vec2(p.x * 3.0 - uTime * 0.05, uTime * 0.03));
      float side = 0.35 + 0.65 * smoothstep(0.1, 0.85, vUv.x);
      col += uColor * band * 0.13 * breathe * shimmer * side * uHorizon;
    }

    if (uShafts > 0.0) {
      vec2 d = p - vec2(uSun.x * uAspect, uSun.y);
      float r = length(d);
      vec2 dir = d / max(r, 1e-4);
      float ang = atan(dir.x, -dir.y);
      float rays = fbm(vec2(ang * 7.0, uTime * 0.06)) * fbm(vec2(ang * 13.0 + 4.0, -uTime * 0.04));
      rays = smoothstep(0.12, 0.5, rays);
      float down = smoothstep(-0.2, 0.9, -dir.y); // fan downward over the model
      float fall = exp(-r * 2.4) * smoothstep(0.0, 0.05, r);
      col += uColor * rays * down * fall * 0.28 * uShafts;
    }

    if (uSpot > 0.0) {
      vec2 sp = vec2(uPointer.x * uAspect, uPointer.y);
      float r = length(p - sp);
      col += uColor * exp(-r * r * 9.0) * 0.10 * uSpot;
    }

    col += (hash(gl_FragCoord.xy + uTime) - 0.5) / 255.0; // dither the gradients
    gl_FragColor = emit(max(col, 0.0), uOpacity);
  }
`;

/* ── Floor: survey pulse + scan sweep on one plane under the grid ────── */

const floorVertex = /* glsl */ `
  varying vec3 vPos;
  varying float vViewDist;
  void main() {
    vPos = vec3(position.x, 0.0, -position.y); // plane is rotated -90° about x
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vViewDist = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const floorFragment = /* glsl */ `
  uniform float uTime, uOpacity, uPulse, uScan;
  uniform vec2 uCenter;
  uniform vec3 uColor;
  varying vec3 vPos;
  varying float vViewDist;
  ${EMIT}

  // Same 2-unit pitch as the GridHelper(120, 60) in hero-model.js.
  float gridLine(vec2 xz) {
    vec2 c = xz / 2.0;
    vec2 g = abs(fract(c - 0.5) - 0.5) / fwidth(c);
    return 1.0 - min(min(g.x, g.y), 1.0);
  }

  void main() {
    float depthFade = mix(1.0, 0.0, smoothstep(8.0, 42.0, vViewDist)); // matches the grid
    float line = gridLine(vPos.xz);
    float k = 0.0;

    if (uPulse > 0.0) {
      float r = distance(vPos.xz, uCenter);
      float rings = 0.0;
      for (int i = 0; i < 3; i++) {
        float ph = fract(uTime * 0.11 + float(i) / 3.0);
        float R = 3.0 + ph * 30.0;
        float w = 0.12 + ph * 0.55;
        rings += smoothstep(w, 0.0, abs(r - R)) * (1.0 - ph) * (1.0 - ph);
      }
      k += rings * (0.35 + line * 1.2) * uPulse;
    }

    if (uScan > 0.0) {
      float ph = fract(uTime * 0.065);
      float z = mix(-34.0, 24.0, ph);            // far -> towards camera
      float dz = vPos.z - z;
      float beam = smoothstep(0.10, 0.0, abs(dz));
      float trail = dz < 0.0 ? exp(dz * 0.45) : 0.0;
      float life = smoothstep(0.0, 0.08, ph) * smoothstep(1.0, 0.85, ph);
      k += (beam * 0.9 + trail * (0.06 + line * 0.9)) * life * uScan;
    }

    gl_FragColor = vec4(uColor, k * depthFade * uOpacity * 0.55);
  }
`;

/* ── Blueprint: dimension lines that draw on ─────────────────────────── */

const draftVertex = /* glsl */ `
  attribute float aDraw;
  varying float vDraw;
  void main() {
    vDraw = aDraw;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const draftFragment = /* glsl */ `
  uniform float uDraw, uOpacity;
  uniform vec3 uColor;
  varying float vDraw;
  void main() {
    if (vDraw > uDraw) discard;
    float head = smoothstep(uDraw - 0.015, uDraw, vDraw); // bright drawing tip
    gl_FragColor = vec4(uColor, uOpacity * (0.55 + head * 1.5));
  }
`;

/* ── Skyline + reflection share a height-faded line shader ───────────── */

const fadeLineVertex = /* glsl */ `
  uniform float uTime, uWobble;
  varying float vH;
  void main() {
    vH = position.y;
    vec3 p = position;
    p.x += sin(p.y * 2.6 + uTime * 1.3) * uWobble;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const fadeLineFragment = /* glsl */ `
  uniform float uOpacity, uBase, uFall, uMinY;
  uniform vec3 uColor;
  varying float vH;
  void main() {
    float h = max(vH - uMinY, 0.0);
    gl_FragColor = vec4(uColor, uOpacity * uBase * exp(-h * uFall));
  }
`;

const beaconVertex = /* glsl */ `
  attribute float aSeed;
  uniform float uTime;
  varying float vOn;
  void main() {
    vOn = smoothstep(0.82, 1.0, sin(uTime * 2.2 + aSeed * 40.0));
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = 120.0 / -mv.z;
  }
`;

const beaconFragment = /* glsl */ `
  uniform float uOpacity;
  uniform vec3 uColor;
  varying float vOn;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    if (r > 0.5) discard;
    gl_FragColor = vec4(uColor, (1.0 - r * 2.0) * vOn * uOpacity * 0.9);
  }
`;

function additive(vertexShader, fragmentShader, uniforms) {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/* ── Builders ─────────────────────────────────────────────────────────── */

function bounds(positions) {
  const b = {
    minX: Infinity,
    minY: Infinity,
    minZ: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
    maxZ: -Infinity,
  };
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i],
      y = positions[i + 1],
      z = positions[i + 2];
    if (x < b.minX) b.minX = x;
    if (x > b.maxX) b.maxX = x;
    if (y < b.minY) b.minY = y;
    if (y > b.maxY) b.maxY = y;
    if (z < b.minZ) b.minZ = z;
    if (z > b.maxZ) b.maxZ = z;
  }
  b.cx = (b.minX + b.maxX) / 2;
  b.cz = (b.minZ + b.maxZ) / 2;
  return b;
}

function textPlane(text, height) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  ctx.font = '500 56px Inter, sans-serif';
  c.width = Math.ceil(ctx.measureText(text).width) + 24;
  c.height = 80;
  ctx.font = '500 56px Inter, sans-serif';
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 12, 42);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    color: ROSE,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  return new THREE.Mesh(new THREE.PlaneGeometry((height * c.width) / c.height, height), mat);
}

/** Dimension strings, extension lines, a survey circle and a centreline. */
function buildBlueprint(b, unit) {
  const segs = [];
  const seg = (a, c) => segs.push(a, c);
  const z = b.cz;
  const tick = 0.28;
  const slash = (x, y) => seg([x - tick, y - tick, z], [x + tick, y + tick, z]);

  // Width, as a plan dimension on the floor in front of the house — above
  // the roofline it sits out of frame in the rest shot.
  const fy = GRID_Y + 0.02;
  const wz = b.maxZ + 1.6;
  seg([b.minX, fy, b.maxZ + 0.3], [b.minX, fy, wz + 0.45]);
  seg([b.maxX, fy, b.maxZ + 0.3], [b.maxX, fy, wz + 0.45]);
  seg([b.minX - 0.5, fy, wz], [b.maxX + 0.5, fy, wz]);
  seg([b.minX - tick, fy, wz + tick], [b.minX + tick, fy, wz - tick]);
  seg([b.maxX - tick, fy, wz + tick], [b.maxX + tick, fy, wz - tick]);

  // Height, to the right.
  const hx = b.maxX + 1.4;
  seg([b.maxX + 0.4, b.minY, z], [hx + 0.45, b.minY, z]);
  seg([b.maxX + 0.4, b.maxY, z], [hx + 0.45, b.maxY, z]);
  seg([hx, b.minY - 0.5, z], [hx, b.maxY + 0.5, z]);
  slash(hx, b.minY);
  slash(hx, b.maxY);

  // Ground datum running out past the plot, and a dashed centreline.
  seg([b.minX - 9, GRID_Y, z], [b.maxX + 9, GRID_Y, z]);
  for (let y = b.minY - 0.6; y < b.maxY + 2.2; y += 0.9) seg([b.cx, y, z], [b.cx, y + 0.45, z]);

  // Survey circle on the floor with 10° ticks.
  const R = Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) * 0.72;
  const N = 96;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2,
      a1 = ((i + 1) / N) * Math.PI * 2;
    seg(
      [b.cx + Math.cos(a0) * R, GRID_Y, b.cz + Math.sin(a0) * R],
      [b.cx + Math.cos(a1) * R, GRID_Y, b.cz + Math.sin(a1) * R]
    );
  }
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const l = i % 9 === 0 ? 1.0 : 0.4;
    seg(
      [b.cx + Math.cos(a) * R, GRID_Y, b.cz + Math.sin(a) * R],
      [b.cx + Math.cos(a) * (R + l), GRID_Y, b.cz + Math.sin(a) * (R + l)]
    );
  }

  const n = segs.length / 2;
  const pos = new Float32Array(segs.length * 3);
  const draw = new Float32Array(segs.length);
  segs.forEach((p, i) => {
    pos.set(p, i * 3);
    const s = Math.floor(i / 2);
    draw[i] = (s + (i % 2)) / n; // each segment draws from its start to its end
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aDraw', new THREE.BufferAttribute(draw, 1));

  const mat = additive(draftVertex, draftFragment, {
    uDraw: { value: 0 },
    uOpacity: { value: 0 },
    uColor: { value: new THREE.Color(ROSE) },
  });
  const group = new THREE.Group();
  group.add(new THREE.LineSegments(geo, mat));

  const w = textPlane(`${((b.maxX - b.minX) * unit).toFixed(2)} M`, 0.42);
  w.position.set(b.cx, fy + 0.3, wz + 0.6);
  const h = textPlane(`${((b.maxY - b.minY) * unit).toFixed(2)} M`, 0.42);
  h.position.set(hx + 0.42, (b.minY + b.maxY) / 2, z);
  h.rotation.z = Math.PI / 2;
  const tag = textPlane('SEC A–A  ·  1:100', 0.34);
  tag.position.set(b.maxX + 6.5, GRID_Y + 0.3, z);
  group.add(w, h, tag);

  return { group, mat, labels: [w, h, tag] };
}

/** A broken ring of wireframe towers well past the grid's fade-out. */
function buildSkyline(b) {
  const box = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
  const unit = box.attributes.position.array;
  const pos = [];
  const tops = [];
  const seeds = [];
  let rnd = 7;
  const rand = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;

  for (let i = 0; i < 90; i++) {
    const a = Math.PI * (1.02 + rand() * 0.96); // the half-ring behind the house
    const r = 36 + rand() * 10;
    const w = 1.2 + rand() * 2.4;
    const d = 1.2 + rand() * 2.4;
    const h = 1.5 + Math.pow(rand(), 2.5) * 7;
    const x = b.cx + Math.cos(a) * r;
    const z = b.cz + Math.sin(a) * r;
    for (let k = 0; k < unit.length; k += 3) {
      pos.push(x + unit[k] * w, GRID_Y + (unit[k + 1] + 0.5) * h, z + unit[k + 2] * d);
    }
    if (h > 5.5) {
      tops.push(x, GRID_Y + h + 0.3, z);
      seeds.push(rand());
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const mat = additive(fadeLineVertex, fadeLineFragment, {
    uTime: { value: 0 },
    uWobble: { value: 0 },
    uOpacity: { value: 0 },
    uBase: { value: 0.16 },
    uFall: { value: 0.11 },
    uMinY: { value: GRID_Y },
    uColor: { value: new THREE.Color(ROSE) },
  });

  const bgeo = new THREE.BufferGeometry();
  bgeo.setAttribute('position', new THREE.Float32BufferAttribute(tops, 3));
  bgeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
  const bmat = additive(beaconVertex, beaconFragment, {
    uTime: { value: 0 },
    uOpacity: { value: 0 },
    uColor: { value: new THREE.Color(0xff5a6a) },
  });

  const group = new THREE.Group();
  group.add(new THREE.LineSegments(geo, mat), new THREE.Points(bgeo, bmat));
  return { group, mats: [mat, bmat] };
}

/** The wireframe mirrored under the floor, fading with depth. */
function buildReflection(positions, b) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = additive(fadeLineVertex, fadeLineFragment, {
    uTime: { value: 0 },
    uWobble: { value: 0.025 },
    uOpacity: { value: 0 },
    uBase: { value: 0.08 },
    uFall: { value: 0.55 },
    uMinY: { value: b.minY },
    uColor: { value: new THREE.Color(ROSE) },
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.scale.y = -1;
  lines.position.y = 2 * GRID_Y; // mirror about the grid plane
  return { lines, mat };
}

function buildVignette() {
  const el = document.createElement('div');
  el.setAttribute('aria-hidden', 'true');
  Object.assign(el.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '3', // same layer as .grain, above the canvas, below <main>
    pointerEvents: 'none',
    background: 'radial-gradient(120% 95% at 62% 42%, transparent 48%, rgba(0,0,0,.72) 100%)',
    opacity: '0',
    transition: 'opacity .6s ease',
  });
  document.body.appendChild(el);
  return el;
}

/* ── The act ─────────────────────────────────────────────────────────── */

/**
 * @param {object} heroAct  the act returned by createHeroModel()
 * @param {{positions: Float32Array}} loaded  the result of loadModelWireframe()
 */
export function createBackdrop(heroAct, loaded) {
  const hero = heroAct.group;
  const group = new THREE.Group();
  group.position.copy(hero.position);
  group.scale.copy(hero.scale);

  const b = bounds(loaded.positions);
  const center = new THREE.Vector2(b.cx, b.cz);

  // Sky quad.
  const sky = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    additive(skyVertex, skyFragment, {
      uTime: { value: 0 },
      uAspect: { value: 1 },
      uOpacity: { value: 1 },
      uNebula: { value: 0 },
      uHorizon: { value: 0 },
      uShafts: { value: 0 },
      uSpot: { value: 0 },
      uHorizonY: { value: 0.4 },
      uSun: { value: new THREE.Vector2(0.7, 0.9) },
      uPointer: { value: new THREE.Vector2(0.5, 0.5) },
      uColor: { value: new THREE.Color(ROSE) },
    })
  );
  sky.material.depthTest = false;
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  group.add(sky);

  // Floor plane, a hair above the grid so it never z-fights it.
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(120, 120, 1, 1),
    additive(floorVertex, floorFragment, {
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uPulse: { value: 0 },
      uScan: { value: 0 },
      uCenter: { value: center },
      uColor: { value: new THREE.Color(ROSE) },
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = GRID_Y + 0.01;
  group.add(floor);

  const blueprint = buildBlueprint(b, 1.3);
  group.add(blueprint.group);

  const skyline = buildSkyline(b);
  group.add(skyline.group);

  const reflection = buildReflection(loaded.positions, b);
  group.add(reflection.lines);

  const vignette = buildVignette();

  // Every layer eases toward its target so toggles fade rather than pop.
  const target = {
    nebula: 0,
    horizon: 0,
    shafts: 0,
    spot: 0,
    pulse: 0,
    scan: 0,
    blueprint: 0,
    skyline: 0,
    reflect: 0,
    vignette: 0,
  };
  const level = { ...target };
  let intensity = 1;

  const camDir = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const sunLocal = new THREE.Vector3(b.cx, b.maxY + 3.5, b.cz);
  let draftClock = 0;

  const project = (v) => {
    tmp.copy(v).project(stage.camera);
    return tmp;
  };

  const act = registerAct('backdrop', {
    group,
    update(dt, t) {
      for (const k in target) level[k] += (target[k] - level[k]) * Math.min(1, dt * 3);

      const fade = heroAct.state.opacity * heroAct.state.env * intensity;
      const u = sky.material.uniforms;
      u.uTime.value = t;
      u.uAspect.value = stage.size.w / Math.max(stage.size.h, 1);
      u.uOpacity.value = fade;
      u.uNebula.value = level.nebula;
      u.uHorizon.value = level.horizon;
      u.uShafts.value = level.shafts;
      u.uSpot.value = level.spot;
      u.uPointer.value.set(stage.pointerEased.x * 0.5 + 0.5, stage.pointerEased.y * 0.5 + 0.5);

      // Horizon = where the grid's depth fade finishes, ~40 units ahead.
      stage.camera.getWorldDirection(camDir);
      camDir.y = 0;
      camDir.normalize();
      tmp.copy(stage.camera.position).addScaledVector(camDir, 40);
      tmp.y = hero.position.y + GRID_Y * hero.scale.y;
      const hz = project(tmp);
      u.uHorizonY.value = THREE.MathUtils.clamp(hz.y * 0.5 + 0.5, -0.2, 1.2);

      const sun = project(hero.localToWorld(tmp.copy(sunLocal)));
      u.uSun.value.set(sun.x * 0.5 + 0.5, sun.y * 0.5 + 0.5);

      const f = floor.material.uniforms;
      f.uTime.value = t;
      f.uOpacity.value = fade;
      f.uPulse.value = level.pulse;
      f.uScan.value = level.scan;

      // Blueprint cycle: draw 4s, hold 6s, fade 1.5s, rest 1s.
      draftClock = target.blueprint ? draftClock + dt : 0;
      const c = draftClock % 12.5;
      const draw = Math.min(1, c / 4);
      const life = c < 10 ? 1 : c < 11.5 ? 1 - (c - 10) / 1.5 : 0;
      blueprint.mat.uniforms.uDraw.value = 1 - Math.pow(1 - draw, 3);
      blueprint.mat.uniforms.uOpacity.value = 0.32 * life * level.blueprint * fade;
      for (const l of blueprint.labels) {
        l.material.opacity =
          0.55 * Math.max(0, (draw - 0.85) / 0.15) * life * level.blueprint * fade;
      }

      for (const m of skyline.mats) {
        m.uniforms.uTime.value = t;
        m.uniforms.uOpacity.value = level.skyline * fade;
      }

      reflection.mat.uniforms.uTime.value = t;
      reflection.mat.uniforms.uOpacity.value = level.reflect * fade;

      vignette.style.opacity = String(level.vignette * fade);
    },
  });

  setActActive('backdrop', true);

  return {
    act,
    layers: Object.keys(target),
    set(name, on) {
      if (name in target) target[name] = on ? 1 : 0;
    },
    get(name) {
      return !!target[name];
    },
    setIntensity(v) {
      intensity = v;
    },
  };
}
