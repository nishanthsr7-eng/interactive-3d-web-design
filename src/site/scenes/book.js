/**
 * The sketchbook as an object: a red cloth-bound hardback on a seamless studio sweep,
 * lit by one large soft light. Three.js, on its own canvas over a CSS background.
 *
 * It is built to be cheap. There is one shadow-casting light and no post-processing, the
 * ground is only drawn where the shadow can fall, and render() is only called when
 * something has moved, so a still book costs nothing at all.
 *
 * Units: the page is 1 tall. The spine runs along z, pages lie out along +x (right) and
 * turn over to -x, y is up.
 */

import * as THREE from 'three';
import { COLS, PAGE_H, PAGE_W, ROWS, layPage } from './paper.js';
import { installSoftShadows, SHADOW_FAR, SHADOW_NEAR } from './soft-shadows.js';

const RIM = 0.018; // how far the boards stand proud of the pages
const BOARD = 0.016;
const STACK = 0.1; // all the paper
const GAP = 0.0011; // between leaves in a stack
const FOV = 26;

/** Leaves that fan over as the book falls open, before the first spread. */
const RIFFLE = 9;
/** How much of the paper has gone over to the left by the first spread. */
const FIRST = 0.44;

const RED = 0xc4293c;
const PAPER = 0xf8f7f4;

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (t) => t * t * (3 - 2 * t);
const span = (v, a, b) => clamp01((v - a) / (b - a));

/**
 * @param {HTMLCanvasElement} canvas
 * @param {number} spreads  how many spreads the book opens to
 */
export function createBook(canvas, spreads) {
  installSoftShadows();
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 14);

  /* ── Light ── */

  // One big source, high on the left and a little behind, as a window or a softbox.
  const key = new THREE.SpotLight(0xfffaf3, 1, 0, 0.27, 0.6, 0);
  key.position.set(-3.1, 5.2, -2.5);
  key.target.position.set(0.05, 0, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = SHADOW_NEAR;
  key.shadow.camera.far = SHADOW_FAR;
  key.shadow.radius = 1.5; // the light's size, as softly as it can fall
  key.shadow.bias = -0.0002;
  key.shadow.normalBias = 0.004;
  // What little the dark room gives back.
  const room = new THREE.HemisphereLight(0xf2f3ff, 0x4a4548, 1);
  // A little back from the front, so the faces turned to the camera are not left grey.
  const fill = new THREE.DirectionalLight(0xffffff, 1);
  fill.position.set(0.8, 1.2, 4);
  scene.add(key, key.target, room, fill);

  /* ── Materials ── */

  const weave = clothTexture();
  weave.anisotropy = maxAniso;
  const cloth = new THREE.MeshStandardMaterial({
    color: RED,
    roughness: 0.82,
    bumpMap: weave,
    bumpScale: 0.7,
    shadowSide: THREE.FrontSide,
  });
  const lining = new THREE.MeshStandardMaterial({ color: 0xeceae5, roughness: 0.95 });
  const edges = new THREE.MeshStandardMaterial({
    map: edgeTexture(),
    roughness: 1,
    shadowSide: THREE.DoubleSide,
  });
  const paper = (opts = {}) =>
    new THREE.MeshStandardMaterial({
      color: PAPER,
      roughness: 0.92,
      shadowSide: THREE.DoubleSide,
      ...opts,
    });

  const shadowed = (mesh) => {
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  };

  /* ── Case: two boards and a spine ── */

  const boardW = PAGE_W + RIM;
  const boardH = PAGE_H + RIM * 2;
  const boardGeo = slab(boardW, boardH, BOARD);

  const back = shadowed(new THREE.Mesh(boardGeo, cloth));
  scene.add(back);

  const front = new THREE.Group();
  front.add(shadowed(new THREE.Mesh(boardGeo, cloth)));
  const print = new THREE.Mesh(
    new THREE.PlaneGeometry(boardW, boardH).rotateX(-Math.PI / 2).translate(boardW / 2, 0, 0),
    new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.5, depthWrite: false })
  );
  print.position.y = BOARD + 0.0006;
  print.receiveShadow = true;
  print.visible = false;
  const endpaper = new THREE.Mesh(
    new THREE.PlaneGeometry(PAGE_W, PAGE_H).rotateX(Math.PI / 2).translate(PAGE_W / 2, 0, 0),
    lining
  );
  endpaper.position.y = -0.0006;
  endpaper.receiveShadow = true;
  front.add(print, endpaper);
  scene.add(front);

  const spine = shadowed(new THREE.Mesh(slab(1, boardH, BOARD), cloth));
  scene.add(spine);

  /* ── The two stacks of paper either side of the spine ── */

  const shape = new Float32Array(3 * (COLS + 1) * (ROWS + 1));
  const shapeNor = new Float32Array(shape.length);
  const stacks = [stack(1), stack(-1)];
  for (const s of stacks) scene.add(s.mesh);

  function stack(side) {
    // Top surface, then the fore edge, then the head and tail edges, sharing one buffer.
    const n = COLS + 1;
    const pos = new Float32Array(n * 2 * 3 + 4 * 3 + n * 4 * 3);
    const uv = new Float32Array((pos.length / 3) * 2);
    const top = [];
    const cut = [];
    // Flipped for the left-hand stack, which is a mirror image.
    const quad = (list, a, b, c, d) =>
      side > 0 ? list.push(a, c, b, b, c, d) : list.push(a, b, c, b, d, c);
    for (let c = 0; c < COLS; c++) quad(top, c, c + 1, n + c, n + c + 1);
    const f = n * 2;
    quad(cut, f, f + 1, f + 2, f + 3);
    const h = f + 4;
    for (let c = 0; c < COLS; c++) {
      quad(cut, h + n + c, h + n + c + 1, h + c, h + c + 1); // head
      quad(cut, h + 2 * n + c, h + 2 * n + c + 1, h + 3 * n + c, h + 3 * n + c + 1); // tail
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex([...top, ...cut]);
    geo.addGroup(0, top.length, 0);
    geo.addGroup(top.length, cut.length, 1);
    const mesh = shadowed(new THREE.Mesh(geo, [paper(), edges]));
    mesh.frustumCulled = false;

    const put = (i, x, y, z, u, v) => {
      pos[i * 3] = x * side;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
      uv[i * 2] = u;
      uv[i * 2 + 1] = v;
    };
    return {
      mesh,
      /** @param {number} height  @param {number} open */
      lay(height, open) {
        mesh.visible = height > 0.002;
        if (!mesh.visible) return;
        const z = PAGE_H / 2;
        // The very curve a page resting on it takes, or the page would sink into it.
        layPage(shape, shapeNor, 0, height, height, open);
        for (let c = 0; c < n; c++) {
          const x = shape[c * 3] * 0.997;
          const y = BOARD + shape[c * 3 + 1];
          put(c, x, y, -z, x, 1);
          put(n + c, x, y, z, x, 0);
          put(h + c, x, y, -z, x, y * 8);
          put(h + n + c, x, BOARD, -z, x, BOARD * 8);
          put(h + 2 * n + c, x, y, z, x, y * 8);
          put(h + 3 * n + c, x, BOARD, z, x, BOARD * 8);
        }
        const x = shape[COLS * 3] * 0.997;
        const y = BOARD + shape[COLS * 3 + 1];
        put(f, x, y, z, 0, y * 8);
        put(f + 1, x, y, -z, 1, y * 8);
        put(f + 2, x, BOARD, z, 0, BOARD * 8);
        put(f + 3, x, BOARD, -z, 1, BOARD * 8);
        geo.attributes.position.needsUpdate = true;
        geo.attributes.uv.needsUpdate = true;
        geo.computeVertexNormals();
      },
    };
  }

  /* ── Leaves ── */

  const index = [];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const a = r * (COLS + 1) + c;
      const d = a + COLS + 1;
      index.push(a, d, a + 1, a + 1, d, d + 1);
    }
  const uvs = [new Float32Array(2 * (COLS + 1) * (ROWS + 1)), null];
  uvs[1] = new Float32Array(uvs[0].length);
  for (let r = 0, i = 0; r <= ROWS; r++)
    for (let c = 0; c <= COLS; c++, i += 2) {
      uvs[0][i] = c / COLS;
      uvs[1][i] = 1 - c / COLS;
      uvs[0][i + 1] = uvs[1][i + 1] = 1 - r / ROWS;
    }

  // The riffle, then one leaf between each pair of spreads and one under the last.
  const count = RIFFLE + spreads;
  const plainFront = paper();
  const plainBack = paper({ side: THREE.BackSide });
  const leaves = Array.from({ length: count }, (_, i) => {
    const pos = new THREE.BufferAttribute(new Float32Array(3 * (COLS + 1) * (ROWS + 1)), 3);
    const nor = new THREE.BufferAttribute(new Float32Array(pos.array.length), 3);
    const sides = uvs.map((uv, k) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', pos);
      geo.setAttribute('normal', nor);
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(index);
      const mesh = new THREE.Mesh(geo, k ? plainBack : plainFront);
      mesh.receiveShadow = true;
      mesh.castShadow = k === 0;
      mesh.frustumCulled = false;
      scene.add(mesh);
      return mesh;
    });
    // One mesh casts for both sides.
    sides[0].customDepthMaterial = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      side: THREE.DoubleSide,
    });
    return {
      t: 0,
      pos,
      nor,
      sides,
      chunk: STACK * (i < RIFFLE ? FIRST / RIFFLE : 0.012),
    };
  });

  /* ── Ground ── */

  // Only the shadow is drawn; the sweep itself is the page's own background, so there is
  // no edge to hide and nothing to shade across the rest of the screen.
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 3.4).rotateX(-Math.PI / 2),
    new THREE.ShadowMaterial({ color: 0, opacity: 0.68 })
  );
  ground.receiveShadow = true;
  // A hair below the book: touching, the two would fight over who shades whom.
  ground.position.set(0.3, -0.005, 0.2);
  const contactMat = new THREE.MeshBasicMaterial({
    map: contactTexture(),
    color: 0,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
  });
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), contactMat);
  contact.position.y = -0.004;
  contact.renderOrder = 1;
  scene.add(ground, contact);

  /* ── State ── */

  /** How far the cover has swung: 0 closed, 1 lying flat on the left. */
  const cover = { t: 0 };
  /** How much is standing up off the book right now, 0 to 1. */
  let lift = 0;

  function lay() {
    const open = smooth(span(cover.t, 0.05, 0.75));
    let moved = 0; // paper gone from the right
    let landed = 0; // paper arrived on the left
    lift = Math.sin(Math.PI * cover.t);
    for (const l of leaves) {
      moved += l.chunk * smooth(span(l.t, 0, 0.45));
      landed += l.chunk * smooth(span(l.t, 0.55, 1));
      lift = Math.max(lift, Math.sin(Math.PI * l.t));
    }
    const right = STACK - moved;
    stacks[0].lay(right, open);
    stacks[1].lay(landed, open);
    leaves.forEach((l, i) => {
      // At rest inside a stack a leaf cannot be seen, so leave it out.
      const buried =
        (l.t === 0 && i > 0 && leaves[i - 1].t === 0) ||
        (l.t === 1 && i < count - 1 && leaves[i + 1].t === 1);
      l.sides[0].visible = l.sides[1].visible = !buried;
      if (buried) return;
      layPage(
        /** @type {Float32Array} */ (l.pos.array),
        /** @type {Float32Array} */ (l.nor.array),
        l.t,
        right + GAP * (count - i),
        landed + GAP * (i + 1),
        open
      );
      l.pos.needsUpdate = l.nor.needsUpdate = true;
      for (const m of l.sides) m.position.y = BOARD;
    });

    // The front board hangs from the top of the spine, which folds down beneath it.
    const swing = Math.PI * cover.t;
    const thick = STACK + GAP * (count + 1);
    const hx = -0.045 * Math.sin(swing);
    const hy = BOARD + thick * (1 - smooth(cover.t));
    front.position.set(hx, hy, 0);
    front.rotation.z = swing;
    const len = Math.hypot(hx, hy - BOARD / 2);
    spine.scale.x = Math.max(0.02, len + BOARD * (1 - cover.t));
    spine.position.set(0, 0, 0);
    spine.rotation.z = Math.atan2(hy, hx);
    spine.visible = cover.t < 0.995;

    const l = boardW * Math.max(0, -Math.cos(swing));
    const w = boardW + l;
    contact.scale.set(w * 1.18 + 0.03, 1, boardH * 1.16);
    contact.position.x = (boardW - l) / 2 + 0.01;
  }

  const target = new THREE.Vector3();
  const box = new THREE.Vector3();

  return {
    cover,
    leaves,
    riffle: RIFFLE,
    canvas,

    /** @param {number} w  @param {number} h  @param {number} dpr */
    resize(w, h, dpr) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    },

    /**
     * az, el: degrees round and above the book. dist: how far. x, z: what it looks at.
     * @param {{az: number, el: number, dist: number, x: number, z: number}} p
     */
    view(p) {
      // Narrower windows step back, so an open spread always fits.
      // It also draws back a little as a page stands up, and settles in again as it lands.
      const dist = p.dist * Math.max(1, 1.62 / camera.aspect) * (1 + 0.13 * lift);
      const az = THREE.MathUtils.degToRad(p.az);
      const el = THREE.MathUtils.degToRad(Math.min(p.el, 89.99));
      target.set(p.x, 0.05 + 0.13 * lift, p.z);
      camera.position
        .set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))
        .multiplyScalar(dist)
        .add(target);
      camera.lookAt(target);
      camera.updateMatrixWorld();
    },

    /** 0 dark, 1 the studio lights full on. */
    light(v) {
      key.intensity = 2.45 * v;
      room.intensity = 0.85 * v;
      fill.intensity = 0.5 * v;
    },

    /** Screen position, 0 to 1 across the canvas, of a point on the closed cover. */
    onCover(u, v) {
      box.set(u * boardW, BOARD * 2 + STACK + GAP * (count + 1), (v - 0.5) * boardH);
      box.project(camera);
      return { x: (box.x + 1) / 2, y: (1 - box.y) / 2 };
    },

    /** Width over height of the cover print. */
    coverAspect: boardW / boardH,

    /** @param {HTMLCanvasElement} image */
    setCover(image) {
      const map = texture(image);
      const mat = /** @type {THREE.MeshStandardMaterial} */ (print.material);
      mat.map?.dispose();
      mat.map = map;
      mat.needsUpdate = true;
      print.visible = true;
    },

    /** The left and right pages of spread i. */
    setSpread(i, left, right) {
      const put = (mesh, image, side) => {
        mesh.material = paper({ map: texture(image), side });
      };
      put(leaves[RIFFLE - 1 + i].sides[1], left, THREE.BackSide);
      put(leaves[RIFFLE + i].sides[0], right, THREE.FrontSide);
    },

    lay,
    render() {
      renderer.render(scene, camera);
    },
    compile: () => renderer.compileAsync(scene, camera),
  };

  function texture(image) {
    const t = new THREE.CanvasTexture(image);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;
    return t;
  }
}

/** A board lying in x 0..w, y 0..h, centred on z, with soft corners. */
function slab(w, d, h) {
  const r = Math.min(0.012, w / 3);
  const b = 0.003;
  const s = new THREE.Shape();
  const z = d / 2;
  s.moveTo(b, -z + b);
  s.lineTo(w - r, -z + b);
  s.quadraticCurveTo(w - b, -z + b, w - b, -z + r);
  s.lineTo(w - b, z - r);
  s.quadraticCurveTo(w - b, z - b, w - r, z - b);
  s.lineTo(b, z - b);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, {
    depth: h - b * 2,
    bevelSize: b,
    bevelThickness: b,
    bevelSegments: 3,
    curveSegments: 6,
  })
    .rotateX(-Math.PI / 2)
    .translate(0, b, 0);
}

function draw(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d'));
  return c;
}

/** Book cloth: a fine, slightly irregular weave, as height. */
function clothTexture() {
  const n = 256;
  const c = draw(n, n, (g) => {
    const img = g.createImageData(n, n);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const over = ((x >> 2) + (y >> 2)) % 2;
        const across = over ? x % 4 : y % 4;
        const v = 118 + 60 * Math.sin(((across + 0.5) / 4) * Math.PI) + 40 * Math.random();
        const i = (y * n + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
    g.putImageData(img, 0, 0);
  });
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(7, 7); // extruded shapes take their uvs from their size, about 0 to 1
  return t;
}

/** The cut edges of a stack of paper: fine uneven lines. */
function edgeTexture() {
  const c = draw(4, 256, (g) => {
    for (let y = 0; y < 256; y++) {
      const v = 212 + Math.random() * 30 - (y % 5 === 0 ? 26 : 0);
      g.fillStyle = `rgb(${v}, ${v - 2}, ${v - 7})`;
      g.fillRect(0, y, 4, 1);
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** The dark where the book meets the surface, as alpha. */
function contactTexture() {
  const n = 128;
  const c = draw(n, n, (g) => {
    const img = g.createImageData(n, n);
    const edge = (v) => smooth(clamp01(Math.min(v, 1 - v) / 0.13));
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const i = (y * n + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
        img.data[i + 3] = 255 * Math.pow(edge((x + 0.5) / n) * edge((y + 0.5) / n), 1.4);
      }
    g.putImageData(img, 0, 0);
  });
  return new THREE.CanvasTexture(c);
}

export { lerp, smooth, span, clamp01 };
