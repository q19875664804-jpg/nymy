import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GlbBuilder, createProceduralTexture } from './glb-writer.mjs';

const OUT_DIR = path.resolve('public/assets/models');
fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

// Deterministic RNG so rebuilds are identical
function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Reusable procedural texture cache
const texCache = new Map();
function tex(key, kind, opts = {}) {
  if (!texCache.has(key)) {
    texCache.set(key, { key, png: createProceduralTexture(kind, opts) });
  }
  return texCache.get(key);
}

// Common materials helpers
const M = {
  soil: () => ({ name: 'soil', texture: tex('soil', 'noise', { color: '#5c3c24', noise: 36, seed: 1 }), roughness: 0.96 }),
  wetSoil: () => ({ name: 'wetSoil', texture: tex('wetSoil', 'noise', { color: '#3b2414', noise: 30, seed: 2 }), roughness: 0.65 }),
  wood: (c = '#9c6b3e', a = '#6e4726', k = 'wood') => ({ name: k, texture: tex(k, 'wood', { color: c, accent: a, seed: k.length * 7 }), roughness: 0.82 }),
  darkWood: () => M.wood('#5e3b22', '#3c2413', 'darkWood'),
  bamboo: () => M.wood('#c2a562', '#8e7438', 'bamboo'),
  leaf: (c = '#4c9e45', a = '#2e6b29', k = 'leaf') => ({ name: k, texture: tex(k, 'leaf', { color: c, accent: a, seed: k.length * 13 }), roughness: 0.68, doubleSided: true }),
  stem: (c = '#538c3e') => ({ name: `stem_${c}`, color: c, roughness: 0.78 }),
  metal: (c = '#9aa8b0', r = 0.34, m = 0.85, k = 'metal') => ({ name: k, texture: tex(k, 'metal', { color: c, seed: k.length * 5 }), roughness: r, metalness: m }),
  brass: () => ({ name: 'brass', color: '#d4a84f', roughness: 0.28, metalness: 0.88 }),
  glass: (c = '#bfe6f5', o = 0.34) => ({ name: `glass_${c}`, color: c, roughness: 0.08, metalness: 0.12, opacity: o, doubleSided: true }),
  solid: (c, r = 0.68, m = 0.0) => ({ name: `s_${c}`, color: c, roughness: r, metalness: m }),
  glow: (c, e, ei = 0.85) => ({ name: `g_${c}`, color: c, emissive: e, emissiveIntensity: ei, roughness: 0.4 }),
  brick: (c = '#a84f3c') => ({ name: 'brick', texture: tex('brick_' + c, 'brick', { color: c, seed: 11 }), roughness: 0.88 }),
  cream: () => ({ name: 'cream', texture: tex('cream', 'noise', { color: '#efe5ce', noise: 16, seed: 5 }), roughness: 0.82 })
};

// Geometry helpers
function leafGeo(len = 0.32, width = 0.12, bend = 0.08) {
  const g = new THREE.PlaneGeometry(width, len, 2, 4);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i) + len / 2; // pivot at base
    const t = Math.max(0, Math.min(1, y / len));
    const taper = Math.sin(t * Math.PI * 0.92 + 0.08);
    const arch = Math.sin(t * Math.PI) * bend - t * t * bend * 0.9;
    pos.setXYZ(i, x * taper * 1.15, y, arch + Math.abs(x) * 0.16);
  }
  g.computeVertexNormals();
  return g;
}

function bladeGeo(h = 0.6, w = 0.06, droop = 0.22) {
  const g = new THREE.PlaneGeometry(w, h, 1, 5);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const t = (pos.getY(i) + h / 2) / h;
    pos.setXYZ(i, x * (1 - t * 0.85), t * h * (1 - t * 0.18), t * t * droop);
  }
  g.computeVertexNormals();
  return g;
}

function ribbedSphereGeo(radius = 0.22, ribs = 8, ribDepth = 0.16, yScale = 0.72) {
  const g = new THREE.SphereGeometry(radius, ribs * 3, 12);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const rFactor = 1 - ribDepth * (0.5 - 0.5 * Math.cos(ang * ribs));
    const dimple = Math.abs(y) > radius * 0.75 ? 0.86 : 1;
    pos.setXYZ(i, x * rFactor, y * yScale * dimple, z * rFactor);
  }
  g.computeVertexNormals();
  return g;
}

function strawberryGeo(r = 0.06) {
  const pts = [
    new THREE.Vector2(0.002, -r * 1.25),
    new THREE.Vector2(r * 0.45, -r * 0.8),
    new THREE.Vector2(r * 0.88, -r * 0.1),
    new THREE.Vector2(r * 0.96, r * 0.55),
    new THREE.Vector2(r * 0.65, r * 0.98),
    new THREE.Vector2(0.002, r * 1.05)
  ];
  return new THREE.LatheGeometry(pts, 10);
}

function chiliGeo(len = 0.18) {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.015, -len * 0.35, 0),
    new THREE.Vector3(0.035, -len * 0.75, 0.01),
    new THREE.Vector3(0.02, -len, 0.015)
  ]);
  const g = new THREE.TubeGeometry(curve, 10, 0.022, 7, false);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = Math.max(0, Math.min(1, -y / len));
    const center = curve.getPoint(t);
    const s = 1 - Math.pow(t, 1.8) * 0.88;
    pos.setXYZ(
      i,
      center.x + (pos.getX(i) - center.x) * s,
      y,
      center.z + (pos.getZ(i) - center.z) * s
    );
  }
  g.computeVertexNormals();
  return g;
}

function carrotGeo(h = 0.24, r = 0.068) {
  const pts = [
    new THREE.Vector2(0.003, 0),
    new THREE.Vector2(r * 0.35, h * 0.28),
    new THREE.Vector2(r * 0.72, h * 0.62),
    new THREE.Vector2(r, h * 0.88),
    new THREE.Vector2(r * 0.68, h),
    new THREE.Vector2(0.003, h * 1.02)
  ];
  return new THREE.LatheGeometry(pts, 10);
}

function onionGeo(r = 0.11) {
  const pts = [
    new THREE.Vector2(0.002, 0),
    new THREE.Vector2(r * 0.85, r * 0.18),
    new THREE.Vector2(r * 1.05, r * 0.58),
    new THREE.Vector2(r * 0.85, r * 1.05),
    new THREE.Vector2(r * 0.35, r * 1.38),
    new THREE.Vector2(r * 0.12, r * 1.72),
    new THREE.Vector2(0.002, r * 1.78)
  ];
  return new THREE.LatheGeometry(pts, 12);
}

function bottleGeo(h = 0.36, r = 0.095, neckR = 0.036, neckH = 0.12) {
  const pts = [
    new THREE.Vector2(0.002, 0),
    new THREE.Vector2(r * 0.94, 0),
    new THREE.Vector2(r, h * 0.06),
    new THREE.Vector2(r, h - neckH - 0.05),
    new THREE.Vector2(r * 0.65, h - neckH),
    new THREE.Vector2(neckR, h - neckH + 0.03),
    new THREE.Vector2(neckR, h),
    new THREE.Vector2(neckR * 1.18, h + 0.015),
    new THREE.Vector2(neckR * 0.8, h + 0.02),
    new THREE.Vector2(0.002, h + 0.02)
  ];
  return new THREE.LatheGeometry(pts, 14);
}

function jarGeo(h = 0.28, r = 0.105) {
  const pts = [
    new THREE.Vector2(0.002, 0),
    new THREE.Vector2(r * 0.9, 0),
    new THREE.Vector2(r, h * 0.08),
    new THREE.Vector2(r, h * 0.72),
    new THREE.Vector2(r * 0.78, h * 0.84),
    new THREE.Vector2(r * 0.8, h),
    new THREE.Vector2(0.002, h)
  ];
  return new THREE.LatheGeometry(pts, 12);
}

function sackGeo(h = 0.42, r = 0.16) {
  const pts = [
    new THREE.Vector2(0.002, 0),
    new THREE.Vector2(r * 0.82, 0),
    new THREE.Vector2(r * 1.05, h * 0.26),
    new THREE.Vector2(r * 0.98, h * 0.56),
    new THREE.Vector2(r * 0.72, h * 0.76),
    new THREE.Vector2(r * 0.44, h * 0.85),
    new THREE.Vector2(r * 0.66, h),
    new THREE.Vector2(0.002, h * 0.96)
  ];
  const g = new THREE.LatheGeometry(pts, 14);
  g.scale(1, 1, 0.72);
  g.computeVertexNormals();
  return g;
}

function bowlGeo(h = 0.14, r = 0.18) {
  const pts = [
    new THREE.Vector2(0.002, 0),
    new THREE.Vector2(r * 0.52, 0),
    new THREE.Vector2(r * 0.86, h * 0.4),
    new THREE.Vector2(r, h),
    new THREE.Vector2(r * 0.9, h),
    new THREE.Vector2(r * 0.76, h * 0.42),
    new THREE.Vector2(r * 0.45, h * 0.12),
    new THREE.Vector2(0.002, h * 0.12)
  ];
  return new THREE.LatheGeometry(pts, 16);
}

// ============================================================
// Crop Specs (17 exact crops matching src/shared/config.ts)
// ============================================================
const CROPS = [
  { id: 'wheat', color: '#e6b85c', leaf: '#7da84b', accent: '#c99335' },
  { id: 'corn', color: '#f2ca44', leaf: '#4d963a', accent: '#d9a426' },
  { id: 'tomato', color: '#e03e36', leaf: '#3f8737', accent: '#a82620' },
  { id: 'strawberry', color: '#e83852', leaf: '#3d823b', accent: '#b82138' },
  { id: 'potato', color: '#c89b68', leaf: '#4b8a3f', accent: '#8f6940' },
  { id: 'rice', color: '#d9c46c', leaf: '#54a64c', accent: '#a8963e' },
  { id: 'soybean', color: '#c8c47a', leaf: '#4f9946', accent: '#99944c' },
  { id: 'carrot', color: '#f27828', leaf: '#47a141', accent: '#c45414' },
  { id: 'cucumber', color: '#4c9c3d', leaf: '#3c8536', accent: '#2f6b24' },
  { id: 'onion', color: '#9c4c8e', leaf: '#4e9c46', accent: '#6e2c63' },
  { id: 'cabbage', color: '#82c48c', leaf: '#46915f', accent: '#5a9e66' },
  { id: 'pumpkin', color: '#eb7a23', leaf: '#3e7d36', accent: '#b85410' },
  { id: 'apple', color: '#d9363e', leaf: '#4b943f', accent: '#991e24' },
  { id: 'grape', color: '#6b389c', leaf: '#458a3a', accent: '#491e73' },
  { id: 'cotton', color: '#f7f7f2', leaf: '#5c7d48', accent: '#dcd8cc' },
  { id: 'chili', color: '#dc2a26', leaf: '#3b8236', accent: '#991512' },
  { id: 'tea', color: '#4eb05b', leaf: '#2d7a3b', accent: '#7cd47d' }
];

const manifest = {
  version: '6.0.0',
  crops: {},
  goods: {},
  tools: {},
  seeds: {},
  buildings: {},
  env: {},
  workers: {}
};

let totalFiles = 0;
let totalBytes = 0;
function save(relPath, builder, roots = null) {
  const full = path.join(OUT_DIR, relPath);
  const bytes = builder.writeFile(full, roots);
  totalFiles++;
  totalBytes += bytes;
  return `/assets/models/${relPath}`;
}

// ============================================================
// 1. Generate ALL 17 Crops x 4 Stages (68 GLBs!)
// ============================================================
function buildSeedStage(crop) {
  const b = new GlbBuilder(`${crop.id}_seed`);
  const rng = mulberry32(crop.id.charCodeAt(0) * 131 + crop.id.charCodeAt(1) * 17);
  // 3 soft soil mounds + peeking cotyledon sprouts
  const moundPositions = [[-0.22, 0, -0.14], [0.22, 0, -0.1], [0, 0, 0.2], [-0.14, 0, 0.14], [0.16, 0, 0.18]];
  moundPositions.slice(0, 4).forEach(([x, y, z], i) => {
    const mound = new THREE.SphereGeometry(0.11 + rng() * 0.03, 9, 6);
    mound.scale(1.1, 0.36, 1.1);
    b.addMeshFromThree(mound, M.soil(), { position: [x, y + 0.02, z] }, `mound_${i}`);
    // Little seed / sprout
    b.addMeshFromThree(new THREE.CylinderGeometry(0.01, 0.014, 0.09, 5), M.stem('#7ec252'), { position: [x, 0.065, z], rotation: [(rng() - 0.5) * 0.25, rng() * 6, (rng() - 0.5) * 0.25] });
    const l = leafGeo(0.09, 0.045, 0.025);
    b.addMeshFromThree(l, M.leaf('#82d156', '#4a912e', `cot_${crop.id}`), { position: [x, 0.095, z], rotation: [1.05, i * 1.4, 0] });
    b.addMeshFromThree(l, M.leaf('#82d156', '#4a912e', `cot_${crop.id}`), { position: [x, 0.095, z], rotation: [1.05, i * 1.4 + Math.PI, 0] });
    // Tiny color-coded crop marker seed speck
    b.addMeshFromThree(new THREE.SphereGeometry(0.018, 6, 5), M.solid(crop.color, 0.6), { position: [x + 0.04, 0.048, z + 0.03] });
  });
  return b;
}

function buildSproutStage(crop) {
  const b = new GlbBuilder(`${crop.id}_sprout`);
  const rng = mulberry32(crop.id.charCodeAt(0) * 97 + crop.id.length * 41);
  const isTree = crop.id === 'apple' || crop.id === 'grape' || crop.id === 'tea';
  const count = isTree ? 1 : 4;
  for (let i = 0; i < count; i++) {
    const cx = count === 1 ? 0 : (i % 2 ? 0.2 : -0.2) + (rng() - 0.5) * 0.08;
    const cz = count === 1 ? 0 : (i < 2 ? -0.2 : 0.2) + (rng() - 0.5) * 0.08;
    const h = isTree ? 0.52 : 0.24 + rng() * 0.1;
    b.addMeshFromThree(
      new THREE.CylinderGeometry(isTree ? 0.028 : 0.012, isTree ? 0.045 : 0.02, h, 7),
      isTree ? M.wood() : M.stem(crop.leaf),
      { position: [cx, h / 2, cz] }
    );
    const leaves = isTree ? 6 : 4;
    for (let k = 0; k < leaves; k++) {
      const ang = (k / leaves) * Math.PI * 2 + rng() * 0.4;
      b.addMeshFromThree(
        leafGeo(isTree ? 0.26 : 0.22, isTree ? 0.11 : 0.085, 0.07),
        M.leaf(crop.leaf, '#2c6628', `leaf_${crop.id}`),
        { position: [cx, h * (0.55 + (k % 2) * 0.32), cz], rotation: [0.8 + rng() * 0.35, ang, 0] }
      );
    }
  }
  return b;
}

function buildFruitingOrMatureCrop(crop, mature) {
  const b = new GlbBuilder(`${crop.id}_${mature ? 'mature' : 'fruiting'}`);
  const rng = mulberry32((crop.id.charCodeAt(0) + (mature ? 9 : 3)) * 211);
  const s = mature ? 1.0 : 0.72;
  const leafMat = M.leaf(crop.leaf, '#295f25', `leaf_${crop.id}`);
  const fruitMat = {
    name: `fruit_${crop.id}`,
    color: mature ? crop.color : '#8fc45a',
    roughness: crop.id === 'tomato' || crop.id === 'chili' || crop.id === 'apple' ? 0.28 : 0.58,
    emissive: mature ? crop.color : undefined,
    emissiveIntensity: mature ? 0.06 : 0
  };

  if (crop.id === 'wheat' || crop.id === 'rice') {
    const isRice = crop.id === 'rice';
    if (isRice) {
      b.addMeshFromThree(new THREE.CylinderGeometry(0.46, 0.48, 0.03, 12), { name: 'paddy_water', color: '#4c8fb0', roughness: 0.12, metalness: 0.2, opacity: 0.7 }, { position: [0, 0.015, 0] });
    }
    const stalks = mature ? 16 : 11;
    const earMat = M.solid(mature ? crop.color : '#8fb848', 0.65);
    for (let i = 0; i < stalks; i++) {
      const ang = (i / stalks) * Math.PI * 2 + (rng() - 0.5) * 0.3;
      const rad = 0.06 + rng() * 0.3;
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      const h = (0.68 + rng() * 0.26) * s;
      const tilt = isRice ? (0.34 + rng() * 0.18) : (0.14 + rng() * 0.16);
      const children = [];
      children.push(b.addMeshFromThree(new THREE.CylinderGeometry(0.008, 0.012, h, 5), M.stem(mature ? (isRice ? '#7da64b' : '#c9a64d') : '#5d9e44'), { position: [0, h / 2, 0] }));
      // Blade leaf
      children.push(b.addMeshFromThree(bladeGeo(h * 0.6, 0.045, 0.14), leafMat, { position: [0, h * 0.25, 0], rotation: [0, rng() * Math.PI * 2, 0] }));
      // Grain ear / panicle
      const earCount = mature ? 4 : 2;
      for (let e = 0; e < earCount; e++) {
        children.push(b.addMeshFromThree(new THREE.SphereGeometry(isRice ? 0.024 : 0.028, 6, 5), earMat, {
          position: [0, h + e * 0.042, isRice ? e * 0.025 : 0],
          scale: [0.85, 1.55, 0.85]
        }));
      }
      b.addGroup(`stalk_${i}`, children, { position: [x, 0, z], rotation: [tilt * Math.cos(ang), 0, tilt * Math.sin(ang)] });
    }
  } else if (crop.id === 'corn') {
    const spots = [[-0.2, -0.14], [0.2, 0.14], [0.16, -0.22]];
    const cornTex = tex('corn_kernels', 'corn', { color: '#f5cd42', seed: 9 });
    spots.slice(0, mature ? 3 : 2).forEach(([x, z], i) => {
      const h = (1.18 + rng() * 0.16) * s;
      const g = [];
      g.push(b.addMeshFromThree(new THREE.CylinderGeometry(0.026, 0.04, h, 7), M.stem('#53943c'), { position: [0, h / 2, 0] }));
      for (let l = 0; l < 6; l++) {
        g.push(b.addMeshFromThree(bladeGeo(0.46 * s, 0.09, 0.28), leafMat, {
          position: [0, h * (0.2 + l * 0.12), 0],
          rotation: [0, l * 1.15 + i, 0]
        }));
      }
      if (mature) {
        // 2 golden cobs with green husks
        for (let c = 0; c < 2; c++) {
          const ang = c * 2.2 + i;
          g.push(b.addMeshFromThree(new THREE.CylinderGeometry(0.042, 0.048, 0.22, 10), { name: 'cob', texture: cornTex, roughness: 0.42 }, {
            position: [Math.cos(ang) * 0.07, h * (0.48 + c * 0.14), Math.sin(ang) * 0.07],
            rotation: [0.32, ang, -0.25]
          }));
          g.push(b.addMeshFromThree(leafGeo(0.18, 0.06, 0.08), M.leaf('#6ea844', '#417025', 'husk'), {
            position: [Math.cos(ang) * 0.05, h * (0.39 + c * 0.14), Math.sin(ang) * 0.05],
            rotation: [0.45, ang, 0]
          }));
        }
        // Top tassel
        for (let t = 0; t < 4; t++) {
          g.push(b.addMeshFromThree(new THREE.CylinderGeometry(0.004, 0.009, 0.18, 4), M.solid('#d9b45b', 0.8), {
            position: [0, h + 0.07, 0],
            rotation: [0.35, t * 1.57, 0.15]
          }));
        }
      }
      b.addGroup(`corn_${i}`, g, { position: [x, 0, z], rotation: [0, rng() * 6, 0] });
    });
  } else if (crop.id === 'tomato') {
    // Bamboo teepee stake
    for (let p = 0; p < 3; p++) {
      const a = (p / 3) * Math.PI * 2;
      b.addMeshFromThree(new THREE.CylinderGeometry(0.014, 0.018, 1.05 * s, 6), M.bamboo(), {
        position: [Math.cos(a) * 0.16, 0.48 * s, Math.sin(a) * 0.16],
        rotation: [-Math.sin(a) * 0.28, 0, Math.cos(a) * 0.28]
      });
    }
    b.addMeshFromThree(new THREE.CylinderGeometry(0.032, 0.04, 0.72 * s, 7), M.stem('#3d7a31'), { position: [0, 0.36 * s, 0] });
    for (let l = 0; l < 11; l++) {
      const a = l * 2.399;
      const y = 0.18 + (l / 11) * 0.65 * s;
      b.addMeshFromThree(leafGeo(0.26 * s, 0.12, 0.08), leafMat, { position: [0, y, 0], rotation: [0.95, a, 0] });
    }
    const tomatoes = mature ? 8 : 5;
    for (let f = 0; f < tomatoes; f++) {
      const a = f * 2.2 + 0.4;
      const y = 0.22 + (f / tomatoes) * 0.56 * s;
      const r = (mature ? 0.068 : 0.046) * (0.9 + rng() * 0.2);
      const px = Math.cos(a) * 0.16 * s, pz = Math.sin(a) * 0.16 * s;
      b.addMeshFromThree(ribbedSphereGeo(r, 7, 0.1, 0.86), fruitMat, { position: [px, y, pz] });
      b.addMeshFromThree(new THREE.ConeGeometry(r * 0.42, 0.035, 5), M.solid('#3a7a2e', 0.7), { position: [px, y + r * 0.82, pz], rotation: [Math.PI, 0, 0] });
    }
  } else if (crop.id === 'strawberry') {
    const berryTex = tex('berry', 'strawberry', { color: '#e6334c', seed: 4 });
    const berryMat = mature ? { name: 'berry', texture: berryTex, roughness: 0.38 } : M.solid('#e8e2d8', 0.65);
    const clumps = [[-0.2, -0.15], [0.2, -0.12], [0, 0.18]];
    clumps.forEach(([x, z], c) => {
      for (let l = 0; l < 6; l++) {
        const a = (l / 6) * Math.PI * 2 + c;
        b.addMeshFromThree(leafGeo(0.24 * s, 0.15, 0.08), leafMat, { position: [x, 0.04, z], rotation: [0.75 + rng() * 0.25, a, 0] });
      }
      const n = mature ? 3 : 2;
      for (let f = 0; f < n; f++) {
        const a = (f / n) * Math.PI * 2 + c * 1.1;
        if (mature) {
          b.addMeshFromThree(strawberryGeo(0.056), berryMat, { position: [x + Math.cos(a) * 0.16, 0.07, z + Math.sin(a) * 0.16], rotation: [0.45, a, 0] });
        } else {
          b.addMeshFromThree(new THREE.CylinderGeometry(0.04, 0.04, 0.012, 5), berryMat, { position: [x + Math.cos(a) * 0.14, 0.16, z + Math.sin(a) * 0.14], rotation: [0.3, a, 0] });
          b.addMeshFromThree(new THREE.SphereGeometry(0.016, 6, 5), M.solid('#f5cc45', 0.5), { position: [x + Math.cos(a) * 0.14, 0.17, z + Math.sin(a) * 0.14] });
        }
      }
    });
  } else if (crop.id === 'potato') {
    b.addMeshFromThree(new THREE.SphereGeometry(0.36, 12, 8), M.soil(), { position: [0, 0.02, 0], scale: [1.2, 0.34, 1.05] });
    for (let i = 0; i < 10; i++) {
      const a = i * 2.399;
      b.addMeshFromThree(new THREE.CylinderGeometry(0.012, 0.016, 0.38 * s, 5), M.stem('#4d8739'), { position: [Math.cos(a) * 0.08, 0.2 * s, Math.sin(a) * 0.08], rotation: [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4] });
      b.addMeshFromThree(leafGeo(0.22 * s, 0.13, 0.06), leafMat, { position: [Math.cos(a) * 0.14, 0.28 * s, Math.sin(a) * 0.14], rotation: [1.0, a, 0] });
    }
    if (mature) {
      [[-0.24, 0.07, 0.22], [0.22, 0.06, 0.2], [0.06, 0.08, -0.26], [-0.14, 0.06, -0.22]].forEach(([x, y, z], i) => {
        b.addMeshFromThree(new THREE.SphereGeometry(0.072 + rng() * 0.015, 9, 7), M.solid('#c79862', 0.88), { position: [x, y, z], scale: [1.3, 0.85, 0.95], rotation: [0, i * 1.2, 0.2] });
      });
    }
  } else if (crop.id === 'soybean') {
    [[-0.17, -0.1], [0.18, 0.12], [0.02, -0.22]].forEach(([x, z], i) => {
      b.addMeshFromThree(new THREE.CylinderGeometry(0.018, 0.024, 0.56 * s, 6), M.stem('#4f8f3e'), { position: [x, 0.28 * s, z] });
      for (let l = 0; l < 6; l++) {
        b.addMeshFromThree(leafGeo(0.2 * s, 0.11, 0.06), leafMat, { position: [x, (0.2 + l * 0.06) * s, z], rotation: [0.95, l * 1.5 + i, 0] });
      }
      if (mature) {
        for (let p = 0; p < 4; p++) {
          const a = p * 1.57 + i;
          b.addMeshFromThree(new THREE.CapsuleGeometry(0.019, 0.09, 4, 6), M.solid('#c7bf69', 0.72), { position: [x + Math.cos(a) * 0.08, (0.24 + p * 0.07) * s, z + Math.sin(a) * 0.08], rotation: [0.3, a, 0.4] });
        }
      }
    });
  } else if (crop.id === 'carrot') {
    const spots = [[-0.2, -0.15], [0.2, -0.14], [0, 0.18], [-0.18, 0.18], [0.18, 0.16]];
    spots.slice(0, mature ? 5 : 4).forEach(([x, z], i) => {
      if (mature) {
        b.addMeshFromThree(carrotGeo(0.22, 0.062), M.solid('#f07324', 0.58), { position: [x, -0.09, z] });
      }
      for (let f = 0; f < 5; f++) {
        const a = (f / 5) * Math.PI * 2 + i;
        b.addMeshFromThree(bladeGeo(0.32 * s, 0.048, 0.18), leafMat, { position: [x, 0.11 * (mature ? 1 : 0.2), z], rotation: [0, a, 0] });
      }
    });
  } else if (crop.id === 'cucumber') {
    // A-frame trellis
    b.addMeshFromThree(new THREE.CylinderGeometry(0.016, 0.018, 0.92 * s, 6), M.bamboo(), { position: [-0.28, 0.42 * s, 0], rotation: [0, 0, -0.25] });
    b.addMeshFromThree(new THREE.CylinderGeometry(0.016, 0.018, 0.92 * s, 6), M.bamboo(), { position: [0.28, 0.42 * s, 0], rotation: [0, 0, 0.25] });
    b.addMeshFromThree(new THREE.CylinderGeometry(0.012, 0.012, 0.65, 6), M.bamboo(), { position: [0, 0.68 * s, 0], rotation: [0, 0, Math.PI / 2] });
    for (let l = 0; l < 10; l++) {
      b.addMeshFromThree(leafGeo(0.28 * s, 0.16, 0.07), leafMat, { position: [(rng() - 0.5) * 0.42, 0.15 + rng() * 0.52 * s, (rng() - 0.5) * 0.18], rotation: [0.9, rng() * 6, 0] });
    }
    if (mature) {
      [[-0.14, 0.46, 0.08], [0.12, 0.38, -0.07], [0.0, 0.56, 0.09], [-0.2, 0.26, -0.05]].forEach(([x, y, z]) => {
        b.addMeshFromThree(new THREE.CapsuleGeometry(0.036, 0.22, 5, 8), M.solid('#3f8f34', 0.42), { position: [x, y, z], rotation: [0.1, 0, 0.15] });
      });
    } else {
      for (let f = 0; f < 4; f++) {
        b.addMeshFromThree(new THREE.SphereGeometry(0.025, 6, 5), M.solid('#f5d142', 0.5), { position: [(rng() - 0.5) * 0.34, 0.28 + rng() * 0.28, 0.1] });
      }
    }
  } else if (crop.id === 'onion') {
    [[-0.2, -0.14], [0.2, -0.1], [0, 0.18], [-0.15, 0.2]].slice(0, mature ? 4 : 3).forEach(([x, z], i) => {
      b.addMeshFromThree(onionGeo((mature ? 0.105 : 0.068)), M.solid(mature ? '#9c4c8e' : '#c8b8d0', 0.48), { position: [x, 0.01, z] });
      for (let t = 0; t < 4; t++) {
        const a = (t / 4) * Math.PI * 2 + i;
        b.addMeshFromThree(new THREE.CylinderGeometry(0.008, 0.016, 0.46 * s, 5), M.stem('#4d9e46'), { position: [x + Math.cos(a) * 0.02, 0.28 * s, z + Math.sin(a) * 0.02], rotation: [0.16 * Math.sin(a), 0, -0.16 * Math.cos(a)] });
      }
    });
  } else if (crop.id === 'cabbage') {
    // Layered ruffled head!
    const core = new THREE.SphereGeometry(0.18 * s, 12, 9);
    core.scale(1, 0.85, 1);
    b.addMeshFromThree(core, M.solid('#b5e0a8', 0.55), { position: [0, 0.15 * s, 0] });
    const rings = mature ? [8, 7, 5] : [6, 5];
    rings.forEach((cnt, ri) => {
      for (let i = 0; i < cnt; i++) {
        const a = (i / cnt) * Math.PI * 2 + ri * 0.4;
        const tilt = 1.15 - ri * 0.28;
        const rad = (0.14 - ri * 0.03) * s;
        b.addMeshFromThree(leafGeo((0.36 - ri * 0.04) * s, (0.28 - ri * 0.03) * s, -0.09), M.leaf(ri === 0 ? '#3f8a58' : '#78bf7c', '#2d6640', `cab_${ri}`), {
          position: [Math.cos(a) * rad, 0.04, Math.sin(a) * rad],
          rotation: [tilt, a - Math.PI / 2, 0]
        });
      }
    });
  } else if (crop.id === 'pumpkin') {
    const pMat = mature ? M.solid('#eb7620', 0.56) : M.solid('#529442', 0.62);
    // Sprawling vines & big leaves
    for (let l = 0; l < 6; l++) {
      const a = (l / 6) * Math.PI * 2;
      b.addMeshFromThree(leafGeo(0.32 * s, 0.26 * s, 0.04), leafMat, { position: [Math.cos(a) * 0.24, 0.08, Math.sin(a) * 0.24], rotation: [1.3, a, 0] });
    }
    const specs = mature ? [[-0.08, 0.17, 0.02, 0.24], [0.28, 0.11, 0.2, 0.14]] : [[0, 0.11, 0, 0.14]];
    specs.forEach(([x, y, z, r]) => {
      b.addMeshFromThree(ribbedSphereGeo(r, 10, 0.22, 0.7), pMat, { position: [x, y, z] });
      b.addMeshFromThree(new THREE.CylinderGeometry(r * 0.11, r * 0.16, r * 0.55, 6), M.wood('#526e28', '#334517', 'p_stem'), { position: [x, y + r * 0.68, z], rotation: [0.22, 0, 0.18] });
    });
  } else if (crop.id === 'apple') {
    // Charming orchard miniature apple tree
    b.addMeshFromThree(new THREE.CylinderGeometry(0.065, 0.105, 0.85 * s, 9), M.wood('#6e482b', '#472c18', 'bark'), { position: [0, 0.42 * s, 0] });
    const puffs = [[0, 1.02 * s, 0, 0.42 * s], [-0.26 * s, 0.88 * s, 0.12, 0.29 * s], [0.25 * s, 0.9 * s, -0.1, 0.3 * s], [0.05, 0.9 * s, 0.26 * s, 0.27 * s], [-0.08, 0.9 * s, -0.25 * s, 0.27 * s]];
    puffs.forEach(([x, y, z, r], i) => {
      b.addMeshFromThree(new THREE.IcosahedronGeometry(r, 1), M.leaf(i % 2 ? '#4d9c40' : '#3d8534', '#265920', 'canopy'), { position: [x, y, z] });
    });
    if (mature) {
      [[-0.3, 0.86, 0.28], [0.28, 0.94, 0.22], [0.1, 1.18, -0.22], [-0.22, 1.08, -0.2], [0.34, 0.82, -0.16], [-0.06, 0.84, 0.34], [0.04, 1.24, 0.16]].forEach(([x, y, z]) => {
        b.addMeshFromThree(new THREE.SphereGeometry(0.058, 8, 7), fruitMat, { position: [x, y, z] });
        b.addMeshFromThree(new THREE.CylinderGeometry(0.005, 0.007, 0.03, 4), M.darkWood(), { position: [x, y + 0.06, z] });
      });
    }
  } else if (crop.id === 'grape') {
    // Wooden vineyard pergola + hanging royal purple grape clusters
    b.addMeshFromThree(new THREE.CylinderGeometry(0.035, 0.042, 1.15 * s, 7), M.wood(), { position: [-0.28, 0.57 * s, 0] });
    b.addMeshFromThree(new THREE.CylinderGeometry(0.035, 0.042, 1.15 * s, 7), M.wood(), { position: [0.28, 0.57 * s, 0] });
    b.addMeshFromThree(new THREE.BoxGeometry(0.86, 0.06, 0.08), M.wood(), { position: [0, 1.08 * s, 0] });
    b.addMeshFromThree(new THREE.BoxGeometry(0.82, 0.04, 0.06), M.wood(), { position: [0, 1.08 * s, 0.22] });
    b.addMeshFromThree(new THREE.BoxGeometry(0.82, 0.04, 0.06), M.wood(), { position: [0, 1.08 * s, -0.22] });
    for (let i = 0; i < 12; i++) {
      b.addMeshFromThree(leafGeo(0.28, 0.22, 0.05), leafMat, { position: [(rng() - 0.5) * 0.65, 1.1 * s, (rng() - 0.5) * 0.44], rotation: [1.45, rng() * 6, 0] });
    }
    const clusters = [[-0.2, 0.94 * s, 0.14], [0.16, 0.92 * s, -0.1], [0.02, 0.9 * s, 0.08]];
    clusters.slice(0, mature ? 3 : 2).forEach(([cx, cy, cz]) => {
      for (let r = 0; r < 10; r++) {
        const yOff = Math.floor(r / 3) * -0.048;
        const a = (r % 3) * 2.1 + r;
        const rad = r > 6 ? 0.014 : 0.038;
        b.addMeshFromThree(new THREE.SphereGeometry(mature ? 0.034 : 0.024, 6, 5), fruitMat, { position: [cx + Math.cos(a) * rad, cy + yOff, cz + Math.sin(a) * rad] });
      }
    });
  } else if (crop.id === 'cotton') {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const x = Math.cos(a) * 0.18, z = Math.sin(a) * 0.18;
      const h = (0.58 + rng() * 0.18) * s;
      b.addMeshFromThree(new THREE.CylinderGeometry(0.012, 0.02, h, 6), M.wood('#5e4c36', '#3e3223', 'cot_stem'), { position: [x, h / 2, z], rotation: [0.15 * Math.sin(a), 0, -0.15 * Math.cos(a)] });
      b.addMeshFromThree(leafGeo(0.2, 0.15, 0.05), M.leaf('#4f7a44', '#315229', 'cot_leaf'), { position: [x, h * 0.52, z], rotation: [0.95, a, 0] });
      if (mature) {
        // Fluffy 4-puff white cotton boll!
        [[0, 0, 0], [0.04, 0.01, 0.02], [-0.04, 0.01, -0.02], [0.01, 0.03, -0.03]].forEach(([dx, dy, dz]) => {
          b.addMeshFromThree(new THREE.SphereGeometry(0.052, 8, 6), M.solid('#f7f6f0', 0.96), { position: [x + dx, h + dy, z + dz] });
        });
      }
    }
  } else if (crop.id === 'chili') {
    b.addMeshFromThree(new THREE.CylinderGeometry(0.026, 0.038, 0.56 * s, 7), M.stem('#3d7a31'), { position: [0, 0.28 * s, 0] });
    for (let i = 0; i < 11; i++) {
      const a = i * 2.399;
      b.addMeshFromThree(leafGeo(0.26 * s, 0.11, 0.06), leafMat, { position: [0, 0.22 + (i / 11) * 0.42 * s, 0], rotation: [0.88, a, 0] });
    }
    const chilis = mature ? 7 : 4;
    for (let c = 0; c < chilis; c++) {
      const a = c * 1.9 + 0.3;
      b.addMeshFromThree(chiliGeo(0.19 * s), fruitMat, { position: [Math.cos(a) * 0.16, 0.32 + (c % 3) * 0.11 * s, Math.sin(a) * 0.16], rotation: [0, a, 0.25] });
    }
  } else if (crop.id === 'tea') {
    // Manicured lush camellia tea bush with glossy golden-jade tips!
    b.addMeshFromThree(new THREE.CylinderGeometry(0.06, 0.08, 0.22, 7), M.wood(), { position: [0, 0.11, 0] });
    const bush = new THREE.SphereGeometry(0.38 * s, 14, 10);
    bush.scale(1.18, 0.72, 1.05);
    b.addMeshFromThree(bush, M.leaf('#2d7a3c', '#1c5227', 'tea_bush'), { position: [0, 0.32 * s, 0] });
    for (let i = 0; i < 14; i++) {
      const a = i * 2.399;
      const r = 0.1 + rng() * 0.24 * s;
      b.addMeshFromThree(leafGeo(0.16, 0.075, 0.04), M.leaf(mature ? '#7fd67a' : '#4fa653', '#2d7a3c', `tea_tip_${mature}`), {
        position: [Math.cos(a) * r, 0.48 * s + rng() * 0.08, Math.sin(a) * r],
        rotation: [0.65, a, 0]
      });
    }
  }
  return b;
}

for (const crop of CROPS) {
  manifest.crops[crop.id] = {
    seed: save(`crops/${crop.id}_seed.glb`, buildSeedStage(crop)),
    sprout: save(`crops/${crop.id}_sprout.glb`, buildSproutStage(crop)),
    fruiting: save(`crops/${crop.id}_fruiting.glb`, buildFruitingOrMatureCrop(crop, false)),
    mature: save(`crops/${crop.id}_mature.glb`, buildFruitingOrMatureCrop(crop, true))
  };
}

// ============================================================
// 2. Generate ALL 17 Seed Packets (Unique PBR kraft labels!)
// ============================================================
for (const crop of CROPS) {
  const b = new GlbBuilder(`seed_${crop.id}`);
  const pktTex = tex(`seed_pkt_${crop.id}`, 'seed_packet', { color: crop.color, accent: crop.accent, size: 64, seed: crop.id.length * 19 });
  b.addMeshFromThree(new THREE.BoxGeometry(0.24, 0.33, 0.065), { name: `pkt_${crop.id}`, texture: pktTex, roughness: 0.85 }, { position: [0, 0.165, 0] });
  // Folded crimp top flap
  b.addMeshFromThree(new THREE.BoxGeometry(0.25, 0.035, 0.075), M.solid(crop.color, 0.78), { position: [0, 0.335, 0] });
  manifest.seeds[`seed_${crop.id}`] = save(`seeds/seed_${crop.id}.glb`, b);
}

// ============================================================
// 3. Generate ALL 4 Hero Farming Tools (FPS Viewmodels + World)
// ============================================================
{
  // water_bucket (galvanized watering can with brass rose spout & blue water)
  const b = new GlbBuilder('water_bucket');
  const body = M.metal('#8fa6b8', 0.32, 0.78, 'galv_can');
  b.addMeshFromThree(new THREE.CylinderGeometry(0.145, 0.125, 0.28, 16), body, { position: [0, 0.14, 0] });
  b.addMeshFromThree(new THREE.TorusGeometry(0.145, 0.012, 6, 16), M.brass(), { position: [0, 0.27, 0], rotation: [Math.PI / 2, 0, 0] });
  b.addMeshFromThree(new THREE.TorusGeometry(0.127, 0.012, 6, 16), M.brass(), { position: [0, 0.025, 0], rotation: [Math.PI / 2, 0, 0] });
  b.addMeshFromThree(new THREE.CylinderGeometry(0.132, 0.132, 0.02, 14), M.glass('#2ca8f0', 0.88), { position: [0, 0.23, 0] });
  // Spout + rose nozzle
  b.addMeshFromThree(new THREE.CylinderGeometry(0.018, 0.032, 0.28, 10), body, { position: [0.2, 0.18, 0], rotation: [0, 0, -0.92] });
  b.addMeshFromThree(new THREE.CylinderGeometry(0.052, 0.024, 0.048, 12), M.brass(), { position: [0.33, 0.27, 0], rotation: [0, 0, -0.92] });
  // Arched carry handle + back handle
  b.addMeshFromThree(new THREE.TorusGeometry(0.14, 0.014, 6, 16, Math.PI), M.darkWood(), { position: [0, 0.27, 0] });
  b.addMeshFromThree(new THREE.TorusGeometry(0.095, 0.014, 6, 14, Math.PI * 1.1), body, { position: [-0.14, 0.16, 0], rotation: [0, 0, Math.PI * 0.45] });
  manifest.tools.water_bucket = save('tools/water_bucket.glb', b);
}
{
  // fertilizer_pack (NPK organic nutrition bag + wooden scoop)
  const b = new GlbBuilder('fertilizer_pack');
  const bagTex = tex('fert_bag', 'label', { color: '#5b8a42', accent: '#f0b842', highlight: '#f7f2e4', size: 64, seed: 31 });
  b.addMeshFromThree(sackGeo(0.42, 0.16), { name: 'fert_sack', texture: bagTex, roughness: 0.84 }, { position: [0, 0, 0] });
  b.addMeshFromThree(new THREE.TorusGeometry(0.072, 0.012, 6, 12), M.wood('#d4aa64', '#9c783c', 'twine'), { position: [0, 0.35, 0], rotation: [Math.PI / 2, 0, 0] });
  b.addMeshFromThree(new THREE.CylinderGeometry(0.014, 0.014, 0.22, 6), M.wood(), { position: [0.16, 0.22, 0.08], rotation: [0.3, 0.2, -0.45] });
  b.addMeshFromThree(new THREE.CylinderGeometry(0.04, 0.024, 0.09, 8), M.brass(), { position: [0.22, 0.32, 0.04], rotation: [0.3, 0.2, -0.45] });
  manifest.tools.fertilizer_pack = save('tools/fertilizer_pack.glb', b);
}
{
  // weed_tool (ergonomic wooden hoe + 3-prong steel claw + herbicide bottle)
  const b = new GlbBuilder('weed_tool');
  b.addMeshFromThree(new THREE.CylinderGeometry(0.022, 0.025, 0.68, 8), M.wood(), { position: [0, 0.34, 0] });
  b.addMeshFromThree(new THREE.CylinderGeometry(0.028, 0.028, 0.16, 8), M.solid('#3a8c54', 0.72), { position: [0, 0.56, 0] });
  b.addMeshFromThree(new THREE.BoxGeometry(0.18, 0.032, 0.04), M.metal('#8c9aa4', 0.3, 0.88, 'steel_claw'), { position: [0, 0.04, 0.04] });
  [-0.07, 0, 0.07].forEach(dx => {
    b.addMeshFromThree(new THREE.ConeGeometry(0.014, 0.14, 5), M.metal('#8c9aa4', 0.28, 0.9, 'steel_tine'), { position: [dx, -0.02, 0.09], rotation: [Math.PI * 0.68, 0, 0] });
  });
  manifest.tools.weed_tool = save('tools/weed_tool.glb', b);
}
{
  // pest_spray (pressurized bio-guard sprayer canister + brass mist lance)
  const b = new GlbBuilder('pest_spray');
  const tankTex = tex('pest_tank', 'label', { color: '#e6ece8', accent: '#d9534f', highlight: '#2fa87c', size: 64, seed: 47 });
  b.addMeshFromThree(new THREE.CylinderGeometry(0.105, 0.11, 0.34, 14), { name: 'spray_tank', texture: tankTex, roughness: 0.42 }, { position: [0, 0.17, 0] });
  b.addMeshFromThree(new THREE.SphereGeometry(0.105, 12, 8), M.solid('#2e9e75', 0.45), { position: [0, 0.34, 0], scale: [1, 0.52, 1] });
  b.addMeshFromThree(new THREE.BoxGeometry(0.13, 0.035, 0.04), M.solid('#e0483e', 0.5), { position: [-0.03, 0.42, 0] });
  b.addMeshFromThree(new THREE.CylinderGeometry(0.012, 0.012, 0.28, 8), M.brass(), { position: [0.16, 0.32, 0], rotation: [0, 0, -0.78] });
  b.addMeshFromThree(new THREE.ConeGeometry(0.024, 0.04, 8), M.brass(), { position: [0.27, 0.43, 0], rotation: [0, 0, -0.78] });
  manifest.tools.pest_spray = save('tools/pest_spray.glb', b);
}

// ============================================================
// 4. Generate ALL 19 Processed Goods (Unique Handcrafted GLBs!)
// ============================================================
const GOODS_BUILDERS = {
  flour: b => {
    b.addMeshFromThree(sackGeo(0.42, 0.16), { name: 'flour_sack', texture: tex('flour_tex', 'label', { color: '#e8dec8', accent: '#c98a3c', highlight: '#a66b24', seed: 1 }), roughness: 0.88 });
    b.addMeshFromThree(new THREE.TorusGeometry(0.072, 0.01, 6, 12), M.wood(), { position: [0, 0.35, 0], rotation: [Math.PI / 2, 0, 0] });
  },
  bread: b => {
    const loaf = new THREE.CapsuleGeometry(0.11, 0.22, 8, 12);
    b.addMeshFromThree(loaf, M.solid('#c77f36', 0.78), { position: [0, 0.11, 0], rotation: [0, 0, Math.PI / 2], scale: [1, 1, 0.8] });
    [-0.08, 0, 0.08].forEach(dx => b.addMeshFromThree(new THREE.BoxGeometry(0.025, 0.025, 0.14), M.solid('#f0cf89', 0.82), { position: [dx, 0.205, 0], rotation: [0, 0.45, 0] }));
    b.addMeshFromThree(new THREE.BoxGeometry(0.42, 0.02, 0.24), M.wood(), { position: [0, 0.01, 0] });
  },
  ketchup: b => {
    b.addMeshFromThree(bottleGeo(0.38, 0.088, 0.032, 0.12), { name: 'ketchup_b', texture: tex('ketchup_t', 'label', { color: '#cc2922', accent: '#e03e36', highlight: '#f2cb44', seed: 2 }), roughness: 0.22 });
    b.addMeshFromThree(new THREE.CylinderGeometry(0.038, 0.038, 0.045, 12), M.solid('#f0eee8', 0.4), { position: [0, 0.405, 0] });
  },
  jam: b => {
    b.addMeshFromThree(jarGeo(0.24, 0.105), M.glass('#b82038', 0.94), { position: [0, 0, 0] });
    b.addMeshFromThree(new THREE.CylinderGeometry(0.112, 0.112, 0.04, 12), { name: 'jam_lid', texture: tex('gingham_r', 'gingham', { color: '#e04252', seed: 3 }), roughness: 0.78 }, { position: [0, 0.25, 0] });
    b.addMeshFromThree(new THREE.CylinderGeometry(0.107, 0.107, 0.09, 12), M.cream(), { position: [0, 0.11, 0] });
  },
  rice_flour: b => {
    b.addMeshFromThree(bowlGeo(0.14, 0.17), M.solid('#e4e8ec', 0.25));
    const mound = new THREE.SphereGeometry(0.14, 12, 8);
    mound.scale(1, 0.45, 1);
    b.addMeshFromThree(mound, M.solid('#faf8f2', 0.96), { position: [0, 0.12, 0] });
  },
  tofu: b => {
    b.addMeshFromThree(new THREE.BoxGeometry(0.38, 0.03, 0.28), M.wood(), { position: [0, 0.015, 0] });
    [[-0.085, -0.055], [0.085, -0.055], [-0.085, 0.055], [0.085, 0.055]].forEach(([x, z]) => {
      b.addMeshFromThree(new THREE.BoxGeometry(0.13, 0.09, 0.09), M.solid('#f7f0dc', 0.58), { position: [x, 0.075, z] });
    });
  },
  soy_oil: b => {
    b.addMeshFromThree(bottleGeo(0.42, 0.092, 0.03, 0.11), M.glass('#e6b42c', 0.86), { position: [0, 0, 0] });
    b.addMeshFromThree(new THREE.CylinderGeometry(0.094, 0.094, 0.12, 12), { name: 'oil_lbl', texture: tex('oil_l', 'label', { color: '#f2c94c', accent: '#6fa842', highlight: '#c9881a', seed: 5 }), roughness: 0.6 }, { position: [0, 0.14, 0] });
    b.addMeshFromThree(new THREE.CylinderGeometry(0.034, 0.034, 0.04, 12), M.solid('#2c7a3b', 0.42), { position: [0, 0.44, 0] });
  },
  cornmeal: b => {
    b.addMeshFromThree(sackGeo(0.4, 0.155), { name: 'cm_sack', texture: tex('cm_t', 'label', { color: '#ebd06a', accent: '#d99a1e', highlight: '#7da63c', seed: 6 }), roughness: 0.86 });
  },
  chips: b => {
    b.addMeshFromThree(new THREE.BoxGeometry(0.24, 0.34, 0.11), { name: 'chips_bag', texture: tex('chips_t', 'label', { color: '#e6b832', accent: '#d94832', highlight: '#f5e4b0', seed: 7 }), roughness: 0.32, metalness: 0.38 }, { position: [0, 0.17, 0] });
    b.addMeshFromThree(new THREE.BoxGeometry(0.25, 0.03, 0.025), M.metal('#f0cb48', 0.25, 0.5, 'chips_crimp'), { position: [0, 0.35, 0] });
    b.addMeshFromThree(new THREE.BoxGeometry(0.25, 0.03, 0.025), M.metal('#f0cb48', 0.25, 0.5, 'chips_crimp'), { position: [0, 0.015, 0] });
  },
  pickle: b => {
    b.addMeshFromThree(jarGeo(0.32, 0.1), M.glass('#a8d998', 0.65));
    [[-0.03, 0.03], [0.03, -0.02], [0, -0.04]].forEach(([x, z], i) => {
      b.addMeshFromThree(new THREE.CapsuleGeometry(0.028, 0.16, 4, 6), M.solid('#4b8c38', 0.45), { position: [x, 0.13, z], rotation: [0.1, i, 0.15] });
    });
    b.addMeshFromThree(new THREE.CylinderGeometry(0.088, 0.088, 0.038, 12), M.brass(), { position: [0, 0.325, 0] });
  },
  onion_powder: b => {
    b.addMeshFromThree(jarGeo(0.24, 0.075), { name: 'op_jar', texture: tex('op_t', 'label', { color: '#d9a4bd', accent: '#8f3f7a', highlight: '#f2e8dc', seed: 8 }), roughness: 0.45 });
    b.addMeshFromThree(new THREE.CylinderGeometry(0.064, 0.064, 0.045, 12), M.metal('#b0b8bd', 0.28, 0.85, 'shaker_cap'), { position: [0, 0.25, 0] });
  },
  canned_veg: b => {
    b.addMeshFromThree(new THREE.CylinderGeometry(0.11, 0.11, 0.26, 16), { name: 'can_veg', texture: tex('can_v', 'label', { color: '#b5bec4', accent: '#54a348', highlight: '#e07a32', seed: 9 }), roughness: 0.32, metalness: 0.55 }, { position: [0, 0.13, 0] });
    b.addMeshFromThree(new THREE.TorusGeometry(0.11, 0.009, 6, 16), M.metal('#d0d6da', 0.25, 0.88, 'can_rim'), { position: [0, 0.26, 0], rotation: [Math.PI / 2, 0, 0] });
    b.addMeshFromThree(new THREE.TorusGeometry(0.11, 0.009, 6, 16), M.metal('#d0d6da', 0.25, 0.88, 'can_rim'), { position: [0, 0.008, 0], rotation: [Math.PI / 2, 0, 0] });
  },
  pumpkin_puree: b => {
    b.addMeshFromThree(bowlGeo(0.14, 0.175), M.solid('#5e4430', 0.65));
    const m = new THREE.SphereGeometry(0.145, 12, 8);
    m.scale(1, 0.38, 1);
    b.addMeshFromThree(m, M.solid('#eb7a23', 0.35), { position: [0, 0.11, 0] });
    b.addMeshFromThree(new THREE.CylinderGeometry(0.008, 0.01, 0.2, 5), M.wood(), { position: [0.09, 0.18, 0], rotation: [0, 0, -0.58] });
  },
  apple_juice: b => {
    b.addMeshFromThree(new THREE.BoxGeometry(0.16, 0.32, 0.16), { name: 'aj_box', texture: tex('aj_t', 'label', { color: '#f0b844', accent: '#d9363e', highlight: '#4b9e3f', seed: 10 }), roughness: 0.45 }, { position: [0, 0.16, 0] });
    b.addMeshFromThree(new THREE.ConeGeometry(0.11, 0.08, 4), M.solid('#e6e2d5', 0.6), { position: [0, 0.35, 0], rotation: [0, Math.PI / 4, 0] });
    b.addMeshFromThree(new THREE.CylinderGeometry(0.022, 0.022, 0.025, 10), M.solid('#d9363e', 0.4), { position: [0.04, 0.36, 0.04] });
  },
  grape_juice: b => {
    b.addMeshFromThree(bottleGeo(0.42, 0.085, 0.03, 0.14), M.glass('#4c1d6e', 0.92));
    b.addMeshFromThree(new THREE.CylinderGeometry(0.087, 0.087, 0.13, 14), { name: 'gj_l', texture: tex('gj_t', 'label', { color: '#efe6d8', accent: '#6b389c', highlight: '#c9a44b', seed: 11 }), roughness: 0.6 }, { position: [0, 0.14, 0] });
    b.addMeshFromThree(new THREE.CylinderGeometry(0.033, 0.033, 0.05, 12), M.brass(), { position: [0, 0.44, 0] });
  },
  chili_sauce: b => {
    b.addMeshFromThree(bottleGeo(0.36, 0.072, 0.026, 0.12), M.glass('#c41c1a', 0.94));
    b.addMeshFromThree(new THREE.CylinderGeometry(0.074, 0.074, 0.11, 12), { name: 'cs_l', texture: tex('cs_t', 'label', { color: '#d92820', accent: '#f2c43d', highlight: '#2e7a34', seed: 12 }), roughness: 0.5 }, { position: [0, 0.12, 0] });
    b.addMeshFromThree(new THREE.CylinderGeometry(0.028, 0.028, 0.045, 10), M.solid('#2e7a34', 0.4), { position: [0, 0.38, 0] });
  },
  cotton_fabric: b => {
    b.addMeshFromThree(new THREE.CylinderGeometry(0.11, 0.11, 0.44, 16), { name: 'fabric', texture: tex('fab_t', 'stripe', { color: '#f7f5ee', accent: '#8caac4', seed: 13 }), roughness: 0.9 }, { position: [0, 0.11, 0], rotation: [0, 0, Math.PI / 2] });
    b.addMeshFromThree(new THREE.CylinderGeometry(0.045, 0.045, 0.48, 10), M.wood(), { position: [0, 0.11, 0], rotation: [0, 0, Math.PI / 2] });
    b.addMeshFromThree(new THREE.CylinderGeometry(0.045, 0.045, 0.09, 10), M.solid('#d95b52', 0.85), { position: [0.18, 0.25, 0.1] });
  },
  tea_pack: b => {
    b.addMeshFromThree(new THREE.BoxGeometry(0.28, 0.22, 0.2), { name: 'tea_tin', texture: tex('tt_t', 'label', { color: '#2b6e3c', accent: '#d9b44a', highlight: '#e8d07c', seed: 14 }), roughness: 0.3, metalness: 0.42 }, { position: [0, 0.11, 0] });
    b.addMeshFromThree(new THREE.BoxGeometry(0.295, 0.045, 0.215), M.brass(), { position: [0, 0.23, 0] });
  },
  veggie_crate: b => {
    b.addMeshFromThree(new THREE.BoxGeometry(0.42, 0.18, 0.3), M.wood('#b5824b', '#7a522a', 'crate_w'), { position: [0, 0.09, 0] });
    b.addMeshFromThree(new THREE.SphereGeometry(0.095, 10, 8), M.solid('#78bf7c', 0.65), { position: [-0.09, 0.2, 0] });
    b.addMeshFromThree(carrotGeo(0.2, 0.045), M.solid('#f07324', 0.55), { position: [0.1, 0.18, -0.05], rotation: [0.6, 0.2, -0.5] });
    b.addMeshFromThree(new THREE.CapsuleGeometry(0.032, 0.14, 5, 6), M.solid('#469438', 0.45), { position: [0.06, 0.21, 0.07], rotation: [0.8, 0.5, 0.3] });
  }
};

for (const [gid, fn] of Object.entries(GOODS_BUILDERS)) {
  const b = new GlbBuilder(`good_${gid}`);
  fn(b);
  manifest.goods[gid] = save(`goods/${gid}.glb`, b);
}

// ============================================================
// 5. Generate 10 Farm Buildings & Interactive Landmarks
// ============================================================
{
  // warehouse (Red barn + metallic silo!)
  const b = new GlbBuilder('warehouse');
  b.addMeshFromThree(new THREE.BoxGeometry(7.6, 3.8, 5.4), M.brick('#a84638'), { position: [-0.8, 1.9, 0] });
  b.addMeshFromThree(new THREE.BoxGeometry(7.9, 0.35, 5.7), M.solid('#e8e4da', 0.8), { position: [-0.8, 0.175, 0] });
  // Pitched barn roof
  const roof = new THREE.CylinderGeometry(3.8, 3.8, 8.2, 3);
  roof.rotateY(Math.PI / 2);
  roof.rotateZ(Math.PI / 2);
  roof.scale(1, 0.62, 0.96);
  b.addMeshFromThree(new THREE.ConeGeometry(4.4, 2.5, 4), M.wood('#5e3824', '#3d2215', 'barn_roof'), { position: [-0.8, 5.0, 0], rotation: [0, Math.PI / 4, 0], scale: [1.38, 1, 1.02] });
  // Big barn sliding door
  b.addMeshFromThree(new THREE.BoxGeometry(2.6, 2.5, 0.18), M.darkWood(), { position: [-0.8, 1.25, 2.75] });
  b.addMeshFromThree(new THREE.BoxGeometry(2.75, 0.14, 0.22), M.cream(), { position: [-0.8, 2.55, 2.78] });
  b.addMeshFromThree(new THREE.BoxGeometry(0.14, 2.5, 0.22), M.cream(), { position: [-0.8, 1.25, 2.78] });
  // Grain silo on right side
  b.addMeshFromThree(new THREE.CylinderGeometry(1.45, 1.45, 6.4, 18), M.metal('#c6cfd4', 0.38, 0.68, 'silo'), { position: [4.2, 3.2, -0.4] });
  b.addMeshFromThree(new THREE.SphereGeometry(1.45, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.metal('#aab4ba', 0.32, 0.78, 'silo_cap'), { position: [4.2, 6.4, -0.4] });
  manifest.buildings.warehouse = save('buildings/warehouse.glb', b);
}
{
  // cold_storage
  const b = new GlbBuilder('cold_storage');
  b.addMeshFromThree(new THREE.BoxGeometry(4.6, 3.1, 4.0), M.solid('#e4eef4', 0.38, 0.12), { position: [0, 1.55, 0] });
  b.addMeshFromThree(new THREE.BoxGeometry(4.72, 0.32, 4.12), M.solid('#3b8ec4', 0.4), { position: [0, 2.75, 0] });
  b.addMeshFromThree(new THREE.BoxGeometry(1.9, 2.3, 0.18), M.metal('#b4c8d8', 0.3, 0.7, 'cold_door'), { position: [0, 1.15, 2.04] });
  b.addMeshFromThree(new THREE.BoxGeometry(1.4, 0.85, 0.45), M.metal('#8c9aa4', 0.4, 0.75, 'ac_unit'), { position: [1.2, 2.2, -2.2] });
  b.addMeshFromThree(new THREE.CylinderGeometry(0.32, 0.32, 0.12, 12), M.solid('#263845', 0.6), { position: [1.2, 2.2, -2.42], rotation: [Math.PI / 2, 0, 0] });
  manifest.buildings.cold_storage = save('buildings/cold_storage.glb', b);
}
{
  // workshop (Deep processing factory with smokestacks + conveyor hopper)
  const b = new GlbBuilder('workshop');
  b.addMeshFromThree(new THREE.BoxGeometry(7.2, 3.9, 5.2), M.brick('#b05d40'), { position: [0, 1.95, 0] });
  b.addMeshFromThree(new THREE.BoxGeometry(7.5, 0.45, 5.5), M.metal('#4c5c68', 0.45, 0.65, 'ws_roof'), { position: [0, 4.05, 0] });
  // Sawtooth glass skylights
  [-1.8, 0.8].forEach(x => {
    b.addMeshFromThree(new THREE.BoxGeometry(1.9, 0.9, 4.2), M.glass('#cceaf5', 0.55), { position: [x, 4.55, 0], rotation: [0, 0, 0.25] });
  });
  // Smokestacks
  b.addMeshFromThree(new THREE.CylinderGeometry(0.38, 0.48, 3.6, 12), M.brick('#7a4236'), { position: [2.6, 5.8, -1.6] });
  b.addMeshFromThree(new THREE.CylinderGeometry(0.45, 0.42, 0.3, 12), M.metal('#3b464f', 0.5, 0.7, 'stack_rim'), { position: [2.6, 7.6, -1.6] });
  b.addMeshFromThree(new THREE.CylinderGeometry(0.28, 0.36, 2.6, 12), M.brick('#7a4236'), { position: [1.5, 5.3, -1.6] });
  // Glowing factory windows
  [-2.0, 0, 2.0].forEach(x => {
    b.addMeshFromThree(new THREE.BoxGeometry(1.25, 1.1, 0.14), M.glow('#f5cf7a', '#f2a840', 0.55), { position: [x, 2.3, 2.62] });
  });
  b.addMeshFromThree(new THREE.BoxGeometry(2.1, 1.9, 0.16), M.metal('#5a6b78', 0.42, 0.7, 'ws_door'), { position: [0, 0.95, 2.62] });
  manifest.buildings.workshop = save('buildings/workshop.glb', b);
}
{
  // greenhouse (Arched steel frame + translucent crystal-clear glass canopy!)
  const b = new GlbBuilder('greenhouse');
  // Base foundation frame (open bottom so plots sit inside cleanly!)
  const archW = 14.2, archL = 19.6, archH = 5.4;
  // Steel arches along length
  for (let i = 0; i <= 5; i++) {
    const z = -archL / 2 + (i / 5) * archL;
    b.addMeshFromThree(new THREE.TorusGeometry(archW / 2, 0.13, 6, 24, Math.PI), M.metal('#b8c8cf', 0.3, 0.85, 'gh_frame'), { position: [0, 0.8, z], scale: [1, archH / (archW / 2), 1] });
  }
  // Longitudinal purlins
  [-0.75, -0.38, 0, 0.38, 0.75].forEach(t => {
    const ang = (0.5 + t * 0.5) * Math.PI;
    const x = Math.cos(ang) * (archW / 2);
    const y = 0.8 + Math.sin(ang) * archH;
    b.addMeshFromThree(new THREE.BoxGeometry(0.11, 0.11, archL), M.metal('#b8c8cf', 0.32, 0.85, 'gh_frame'), { position: [x, y, 0] });
  });
  // Translucent arched glass shell
  const shell = new THREE.CylinderGeometry(archW / 2, archW / 2, archL, 24, 1, true, 0, Math.PI);
  shell.rotateZ(Math.PI / 2);
  shell.rotateY(Math.PI / 2);
  shell.scale(1, archH / (archW / 2), 1);
  b.addMeshFromThree(shell, M.glass('#c8f0ff', 0.22), { position: [0, 0.8, 0] });
  manifest.buildings.greenhouse = save('buildings/greenhouse.glb', b);
}
{
  // market_terminal (Cozy timber-and-steel trading kiosk with glowing CLOB screens!)
  const b = new GlbBuilder('market_terminal');
  b.addMeshFromThree(new THREE.BoxGeometry(4.8, 0.32, 3.2), M.solid('#d9d2c5', 0.85), { position: [0, 0.16, 0] });
  [[-2.1, -1.2], [2.1, -1.2], [-2.1, 1.2], [2.1, 1.2]].forEach(([x, z]) => {
    b.addMeshFromThree(new THREE.CylinderGeometry(0.11, 0.13, 3.0, 8), M.darkWood(), { position: [x, 1.65, z] });
  });
  b.addMeshFromThree(new THREE.BoxGeometry(4.6, 1.05, 0.85), M.wood(), { position: [0, 0.84, 0.7] });
  // Striped canopy awning
  b.addMeshFromThree(new THREE.BoxGeometry(5.2, 0.28, 3.8), { name: 'awning', texture: tex('awning', 'stripe', { color: '#2b7a5c', accent: '#f2e8d0', seed: 3 }), roughness: 0.78 }, { position: [0, 3.25, 0], rotation: [0.08, 0, 0] });
  // 3 glowing candlestick screens
  const screenMat = { name: 'screen_k', texture: tex('kline_scr', 'screen', { size: 64, seed: 8 }), emissive: '#225e4f', emissiveIntensity: 0.9, roughness: 0.18 };
  [-1.3, 0, 1.3].forEach((x, i) => {
    b.addMeshFromThree(new THREE.BoxGeometry(1.12, 0.76, 0.09), M.solid('#1b2426', 0.4, 0.7), { position: [x, 1.98, 0.2 - Math.abs(x) * 0.12], rotation: [0, (1 - i) * 0.18, 0] });
    b.addMeshFromThree(new THREE.PlaneGeometry(1.02, 0.66), screenMat, { position: [x, 1.98, 0.25 - Math.abs(x) * 0.12], rotation: [0, (1 - i) * 0.18, 0] });
  });
  manifest.buildings.market_terminal = save('buildings/market_terminal.glb', b);
}
{
  // order_board
  const b = new GlbBuilder('order_board');
  b.addMeshFromThree(new THREE.CylinderGeometry(0.09, 0.11, 2.7, 8), M.darkWood(), { position: [-1.3, 1.35, 0] });
  b.addMeshFromThree(new THREE.CylinderGeometry(0.09, 0.11, 2.7, 8), M.darkWood(), { position: [1.3, 1.35, 0] });
  b.addMeshFromThree(new THREE.BoxGeometry(2.9, 1.7, 0.16), M.wood('#b5854f', '#78502a', 'cork'), { position: [0, 1.85, 0] });
  b.addMeshFromThree(new THREE.BoxGeometry(3.25, 0.2, 0.85), M.wood('#5e3824', '#382115', 'ob_roof'), { position: [0, 2.82, 0.06], rotation: [0.16, 0, 0] });
  // Pinned order parchment cards
  [[-0.85, 2.15], [0, 2.2], [0.85, 2.1], [-0.45, 1.5], [0.5, 1.52]].forEach(([x, y], i) => {
    b.addMeshFromThree(new THREE.BoxGeometry(0.56, 0.44, 0.03), M.cream(), { position: [x, y, 0.1], rotation: [0, 0, (i % 2 ? 0.05 : -0.05)] });
    b.addMeshFromThree(new THREE.SphereGeometry(0.025, 6, 5), M.solid('#d9463e', 0.4), { position: [x, y + 0.18, 0.13] });
  });
  manifest.buildings.order_board = save('buildings/order_board.glb', b);
}
{
  // sleep_cabin (Cozy farmhouse cottage with glowing lantern & warm windows!)
  const b = new GlbBuilder('sleep_cabin');
  b.addMeshFromThree(new THREE.BoxGeometry(6.4, 3.2, 5.0), M.wood('#c29460', '#876037', 'cabin_w'), { position: [0, 1.6, 0] });
  b.addMeshFromThree(new THREE.BoxGeometry(6.7, 0.35, 6.2), M.solid('#9e9588', 0.9), { position: [0, 0.175, 0.5] });
  b.addMeshFromThree(new THREE.ConeGeometry(4.8, 2.4, 4), M.solid('#7a3f30', 0.82), { position: [0, 4.35, 0], rotation: [0, Math.PI / 4, 0], scale: [1.18, 1, 0.96] });
  b.addMeshFromThree(new THREE.BoxGeometry(0.85, 1.8, 0.85), M.brick('#8a4f40'), { position: [-1.8, 4.8, -1.0] });
  b.addMeshFromThree(new THREE.BoxGeometry(1.15, 2.1, 0.16), M.darkWood(), { position: [0, 1.15, 2.52] });
  [-1.7, 1.7].forEach(x => {
    b.addMeshFromThree(new THREE.BoxGeometry(1.1, 0.95, 0.14), M.glow('#ffdfa0', '#f5b342', 0.7), { position: [x, 1.75, 2.52] });
  });
  // Porch awning + glowing lantern
  b.addMeshFromThree(new THREE.BoxGeometry(3.2, 0.16, 1.4), M.darkWood(), { position: [0, 2.5, 3.05], rotation: [0.22, 0, 0] });
  b.addMeshFromThree(new THREE.SphereGeometry(0.16, 8, 6), M.glow('#ffe8a3', '#ffb830', 1.0), { position: [0.95, 2.1, 3.4] });
  manifest.buildings.sleep_cabin = save('buildings/sleep_cabin.glb', b);
}
{
  // upgrade_kiosk (Signpost & blueprint stand)
  const b = new GlbBuilder('upgrade_kiosk');
  b.addMeshFromThree(new THREE.BoxGeometry(2.2, 1.05, 1.1), M.wood(), { position: [0, 0.525, 0] });
  b.addMeshFromThree(new THREE.BoxGeometry(1.9, 0.04, 0.9), M.solid('#2f6db8', 0.5), { position: [0, 1.08, 0] });
  b.addMeshFromThree(new THREE.CylinderGeometry(0.06, 0.06, 0.65, 8), M.cream(), { position: [-0.65, 1.16, 0.2], rotation: [0, 0.2, Math.PI / 2] });
  b.addMeshFromThree(new THREE.SphereGeometry(0.18, 10, 8), M.solid('#f2c037', 0.45), { position: [0.6, 1.1, 0.15], scale: [1, 0.65, 1] });
  manifest.buildings.upgrade_kiosk = save('buildings/upgrade_kiosk.glb', b);
}
{
  // water_tower
  const b = new GlbBuilder('water_tower');
  [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]].forEach(([x, z]) => {
    b.addMeshFromThree(new THREE.CylinderGeometry(0.12, 0.15, 5.2, 7), M.darkWood(), { position: [x, 2.6, z], rotation: [z * -0.05, 0, x * 0.05] });
  });
  b.addMeshFromThree(new THREE.CylinderGeometry(1.75, 1.75, 2.8, 16), M.wood('#8f6239', '#614023', 'wt_wood'), { position: [0, 6.2, 0] });
  [5.4, 6.2, 7.0].forEach(y => b.addMeshFromThree(new THREE.TorusGeometry(1.77, 0.05, 5, 16), M.metal('#404c54', 0.5, 0.8, 'hoop'), { position: [0, y, 0], rotation: [Math.PI / 2, 0, 0] }));
  b.addMeshFromThree(new THREE.ConeGeometry(2.05, 1.4, 16), M.metal('#5a6b78', 0.45, 0.72, 'wt_roof'), { position: [0, 8.3, 0] });
  manifest.buildings.water_tower = save('buildings/water_tower.glb', b);
}
{
  // fence_section
  const b = new GlbBuilder('fence_section');
  b.addMeshFromThree(new THREE.BoxGeometry(0.16, 1.05, 0.16), M.wood(), { position: [-1.4, 0.525, 0] });
  b.addMeshFromThree(new THREE.BoxGeometry(0.16, 1.05, 0.16), M.wood(), { position: [1.4, 0.525, 0] });
  b.addMeshFromThree(new THREE.BoxGeometry(3.0, 0.12, 0.08), M.wood(), { position: [0, 0.78, 0] });
  b.addMeshFromThree(new THREE.BoxGeometry(3.0, 0.12, 0.08), M.wood(), { position: [0, 0.36, 0] });
  manifest.buildings.fence_section = save('buildings/fence_section.glb', b);
}

// ============================================================
// 6. Generate 8 Environment & Hazard GLBs
// ============================================================
{
  const b = new GlbBuilder('weed');
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    b.addMeshFromThree(bladeGeo(0.28 + (i % 3) * 0.08, 0.055, 0.16), M.leaf('#567a32', '#354f1c', 'weed_l'), { position: [Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05], rotation: [0, a, 0] });
  }
  b.addMeshFromThree(new THREE.SphereGeometry(0.032, 6, 5), M.solid('#e0c83a', 0.6), { position: [0, 0.28, 0] });
  manifest.env.weed = save('env/weed.glb', b);
}
{
  const b = new GlbBuilder('pest');
  [[0, 0.32, 0], [0.16, 0.42, 0.12], [-0.14, 0.38, -0.1], [0.06, 0.48, -0.14]].forEach(([x, y, z], i) => {
    b.addMeshFromThree(new THREE.CapsuleGeometry(0.025, 0.06, 4, 6), M.solid('#2e2620', 0.5), { position: [x, y, z], rotation: [0.5, i * 1.4, 0.9] });
    b.addMeshFromThree(new THREE.BoxGeometry(0.11, 0.008, 0.04), M.glass('#e6f5ff', 0.55), { position: [x, y + 0.03, z], rotation: [0.2, i * 1.4, 0.25] });
  });
  manifest.env.pest = save('env/pest.glb', b);
}
{
  const b = new GlbBuilder('tree_oak');
  b.addMeshFromThree(new THREE.CylinderGeometry(0.26, 0.42, 2.8, 9), M.wood('#6b472a', '#452b17', 'oak_bark'), { position: [0, 1.4, 0] });
  [[0, 3.6, 0, 1.65], [-1.05, 2.95, 0.5, 1.05], [1.05, 3.1, -0.4, 1.15], [0.2, 3.05, 1.0, 0.95], [-0.25, 3.0, -1.0, 1.0]].forEach(([x, y, z, r], i) => {
    b.addMeshFromThree(new THREE.IcosahedronGeometry(r, 1), M.leaf(i % 2 ? '#4d9c44' : '#3d8237', '#255422', 'oak_leaf'), { position: [x, y, z] });
  });
  manifest.env.tree_oak = save('env/tree_oak.glb', b);
}
{
  const b = new GlbBuilder('tree_pine');
  b.addMeshFromThree(new THREE.CylinderGeometry(0.18, 0.3, 2.0, 8), M.darkWood(), { position: [0, 1.0, 0] });
  [[1.85, 2.1, 2.3], [1.45, 2.0, 3.6], [1.0, 1.85, 4.9]].forEach(([r, h, y], i) => {
    b.addMeshFromThree(new THREE.ConeGeometry(r, h, 8), M.leaf(i % 2 ? '#2f6e3f' : '#265c34', '#183d22', 'pine_n'), { position: [0, y, 0] });
  });
  manifest.env.tree_pine = save('env/tree_pine.glb', b);
}
{
  // Windmill with named "windmill_blades" child group at hub so client spins it smoothly!
  const b = new GlbBuilder('windmill');
  const tower = b.addMeshFromThree(new THREE.CylinderGeometry(1.15, 2.35, 9.2, 10), M.cream(), { position: [0, 4.6, 0] });
  const roof = b.addMeshFromThree(new THREE.ConeGeometry(1.45, 2.1, 10), M.solid('#7a3f30', 0.8), { position: [0, 10.1, 0] });
  const door = b.addMeshFromThree(new THREE.BoxGeometry(1.1, 1.8, 0.25), M.darkWood(), { position: [0, 0.9, 2.2] });
  const hub = b.addMeshFromThree(new THREE.CylinderGeometry(0.28, 0.28, 0.7, 10), M.darkWood(), { position: [0, 0, 0.1], rotation: [Math.PI / 2, 0, 0] });
  const bladeNodes = [hub];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const arm = b.addMeshFromThree(new THREE.BoxGeometry(0.22, 4.8, 0.1), M.darkWood(), { position: [Math.sin(a) * 2.4, Math.cos(a) * 2.4, 0.28], rotation: [0, 0, -a] });
    const sail = b.addMeshFromThree(new THREE.BoxGeometry(0.95, 3.8, 0.05), M.cream(), { position: [Math.sin(a) * 2.6 + Math.cos(a) * 0.45, Math.cos(a) * 2.6 - Math.sin(a) * 0.45, 0.3], rotation: [0.08, 0, -a] });
    bladeNodes.push(arm, sail);
  }
  const bladesGroup = b.addGroup('windmill_blades', bladeNodes, { position: [0, 8.6, 1.45] });
  manifest.env.windmill = save('env/windmill.glb', b, [tower, roof, door, bladesGroup]);
}
{
  const b = new GlbBuilder('stone_well');
  b.addMeshFromThree(new THREE.CylinderGeometry(0.92, 0.98, 0.95, 14), M.solid('#8b9094', 0.92), { position: [0, 0.475, 0] });
  b.addMeshFromThree(new THREE.CylinderGeometry(0.72, 0.72, 0.14, 14), M.glass('#2e8ac4', 0.85), { position: [0, 0.82, 0] });
  b.addMeshFromThree(new THREE.CylinderGeometry(0.08, 0.08, 1.65, 6), M.darkWood(), { position: [-0.82, 1.65, 0] });
  b.addMeshFromThree(new THREE.CylinderGeometry(0.08, 0.08, 1.65, 6), M.darkWood(), { position: [0.82, 1.65, 0] });
  b.addMeshFromThree(new THREE.ConeGeometry(1.38, 0.9, 4), M.wood('#6b412a', '#452819', 'well_roof'), { position: [0, 2.72, 0], rotation: [0, Math.PI / 4, 0] });
  manifest.env.stone_well = save('env/stone_well.glb', b);
}
{
  const b = new GlbBuilder('hay_bale');
  b.addMeshFromThree(new THREE.CylinderGeometry(0.62, 0.62, 1.25, 16), { name: 'hay', texture: tex('hay', 'stripe', { color: '#dfb850', accent: '#b88e2e', seed: 7 }), roughness: 0.95 }, { position: [0, 0.62, 0], rotation: [0, 0, Math.PI / 2] });
  manifest.env.hay_bale = save('env/hay_bale.glb', b);
}
{
  const b = new GlbBuilder('crate_stack');
  [[0, 0.3, 0], [0.68, 0.3, 0.04], [0.32, 0.9, 0.02]].forEach(([x, y, z], i) => {
    b.addMeshFromThree(new THREE.BoxGeometry(0.6, 0.6, 0.6), M.wood('#b5824b', '#7a522a', 'cs_w'), { position: [x - 0.3, y, z], rotation: [0, (i % 2 ? 0.12 : -0.06), 0] });
  });
  manifest.env.crate_stack = save('env/crate_stack.glb', b);
}

// ============================================================
// 7. Generate ALL 6 Automated Worker Bot GLBs
// ============================================================
const WORKERS = [
  { key: 'water', color: '#4c82c4', accent: '#7bc6f5' },
  { key: 'weed', color: '#46b576', accent: '#a8e89e' },
  { key: 'fertilize', color: '#e09a38', accent: '#f5dc78' },
  { key: 'pest', color: '#d9534f', accent: '#f59c98' },
  { key: 'planter', color: '#9c6eb8', accent: '#d9b8f0' },
  { key: 'harvester', color: '#e5a440', accent: '#ffe18a' }
];
for (const w of WORKERS) {
  const b = new GlbBuilder(`worker_${w.key}`);
  // Cute farm helper bot/worker with sun hat, overalls torso, backpack tank, swinging arms/legs!
  b.addMeshFromThree(new THREE.CapsuleGeometry(0.18, 0.24, 6, 10), M.solid(w.color, 0.45), { position: [0, 0.56, 0] });
  // Head + visor face
  b.addMeshFromThree(new THREE.SphereGeometry(0.17, 12, 10), M.solid('#f5d5b5', 0.65), { position: [0, 0.96, 0] });
  b.addMeshFromThree(new THREE.BoxGeometry(0.19, 0.055, 0.05), M.solid('#1f2c33', 0.2), { position: [0, 0.97, 0.145] });
  // Straw/role sun hat
  b.addMeshFromThree(new THREE.CylinderGeometry(0.32, 0.34, 0.04, 14), M.solid('#e3c178', 0.85), { position: [0, 1.09, 0] });
  b.addMeshFromThree(new THREE.CylinderGeometry(0.16, 0.19, 0.12, 14), M.solid(w.color, 0.6), { position: [0, 1.15, 0] });
  // Backpack role module
  b.addMeshFromThree(new THREE.BoxGeometry(0.24, 0.28, 0.14), M.solid(w.accent, 0.35, 0.2), { position: [0, 0.6, -0.2] });
  // Legs & boots
  b.addMeshFromThree(new THREE.CapsuleGeometry(0.068, 0.18, 4, 8), M.solid('#3a4a58', 0.7), { position: [-0.095, 0.2, 0] });
  b.addMeshFromThree(new THREE.CapsuleGeometry(0.068, 0.18, 4, 8), M.solid('#3a4a58', 0.7), { position: [0.095, 0.2, 0] });
  // Arms
  b.addMeshFromThree(new THREE.CapsuleGeometry(0.055, 0.2, 4, 8), M.solid(w.color, 0.5), { position: [-0.24, 0.62, 0.05], rotation: [0.4, 0, 0.2] });
  b.addMeshFromThree(new THREE.CapsuleGeometry(0.055, 0.2, 4, 8), M.solid(w.color, 0.5), { position: [0.24, 0.62, 0.05], rotation: [0.4, 0, -0.2] });
  manifest.workers[w.key] = save(`workers/worker_${w.key}.glb`, b);
}

fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`Generated ${totalFiles} GLB assets (${(totalBytes / 1024 / 1024).toFixed(2)} MB total) + manifest.json`);
