import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// ============================================================
// Pure-Node PNG Encoder (RGBA 8-bit, zero native dependencies)
// ============================================================
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

export function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter: None
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), rowStart + 1);
  }
  const compressed = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

// ============================================================
// Procedural PBR Texture Generators (Crisp Stylized-Realistic)
// ============================================================
function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function hash2(x, y, seed = 1) {
  const h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return h - Math.floor(h);
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

export function createProceduralTexture(kind, opts = {}) {
  const size = opts.size || 64;
  const rgba = new Uint8Array(size * size * 4);
  const c1 = hexToRgb(opts.color || '#88aa66');
  const c2 = hexToRgb(opts.accent || '#446633');
  const c3 = hexToRgb(opts.highlight || '#ffffff');
  const seed = opts.seed || 1;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      let r = c1[0], g = c1[1], b = c1[2], a = 255;
      const n = hash2(x, y, seed);
      const ns = (hash2(Math.floor(x / 3), Math.floor(y / 3), seed) * 0.6 + n * 0.4);

      if (kind === 'leaf') {
        const vein = Math.abs(u - 0.5);
        const rib = Math.abs(Math.sin((v * 14 + vein * 12) * Math.PI));
        const mix = vein < 0.03 ? 0.55 : rib > 0.92 ? 0.25 : 0;
        const grad = 0.85 + (1 - v) * 0.28 + (ns - 0.5) * 0.14;
        r = (c1[0] * (1 - mix) + c2[0] * mix) * grad;
        g = (c1[1] * (1 - mix) + c2[1] * mix) * grad;
        b = (c1[2] * (1 - mix) + c2[2] * mix) * grad;
      } else if (kind === 'wood') {
        const ring = Math.sin((u * 18 + Math.sin(v * 6 + seed) * 1.4) * Math.PI) * 0.5 + 0.5;
        const plank = (Math.floor(u * 4) % 2) * 0.08 + (Math.abs((u * 4) % 1 - 0.02) < 0.04 ? -0.35 : 0);
        const m = ring * 0.4 + (ns - 0.5) * 0.15 + plank;
        r = c1[0] * (1 - m * 0.35) + c2[0] * (m * 0.35);
        g = c1[1] * (1 - m * 0.35) + c2[1] * (m * 0.35);
        b = c1[2] * (1 - m * 0.35) + c2[2] * (m * 0.35);
      } else if (kind === 'brick') {
        const row = Math.floor(v * 8);
        const bu = (u * 4 + (row % 2) * 0.5) % 1;
        const bv = (v * 8) % 1;
        const mortar = bu < 0.06 || bv < 0.11;
        if (mortar) {
          r = 212; g = 204; b = 190;
        } else {
          const tint = 0.82 + hash2(Math.floor(u * 4 + (row % 2) * 0.5), row, seed) * 0.3 + (ns - 0.5) * 0.12;
          r = c1[0] * tint; g = c1[1] * tint; b = c1[2] * tint;
        }
      } else if (kind === 'metal') {
        const wave = Math.sin(u * Math.PI * 16) * 0.5 + 0.5;
        const brush = (hash2(x, Math.floor(y / 6), seed) - 0.5) * 0.1;
        const m = 0.82 + wave * 0.25 + brush;
        r = c1[0] * m; g = c1[1] * m; b = c1[2] * m;
      } else if (kind === 'seed_packet') {
        // Kraft paper pouch with color stripe and crisp center emblem!
        const border = u < 0.08 || u > 0.92 || v < 0.06 || v > 0.94;
        const topBand = v < 0.24;
        const botBand = v > 0.78;
        const dx = u - 0.5, dy = v - 0.5;
        const dist = Math.hypot(dx, dy);
        const grain = (ns - 0.5) * 14;
        if (border) {
          r = c2[0] * 0.75 + grain; g = c2[1] * 0.75 + grain; b = c2[2] * 0.75 + grain;
        } else if (topBand || botBand) {
          r = c1[0] + grain; g = c1[1] + grain; b = c1[2] + grain;
        } else if (dist < 0.22) {
          // Emblem circle
          r = c1[0] * 0.92 + c3[0] * 0.08;
          g = c1[1] * 0.92 + c3[1] * 0.08;
          b = c1[2] * 0.92 + c3[2] * 0.08;
          if (dist > 0.19) { r = c2[0]; g = c2[1]; b = c2[2]; }
        } else if (v > 0.69 && v < 0.73 && u > 0.2 && u < 0.8) {
          r = c2[0]; g = c2[1]; b = c2[2];
        } else {
          // warm cream kraft paper
          r = 240 + grain; g = 228 + grain; b = 200 + grain;
        }
      } else if (kind === 'corn') {
        const ku = (u * 10) % 1;
        const kv = (v * 14) % 1;
        const d = Math.hypot(ku - 0.5, kv - 0.5);
        const shade = d < 0.42 ? 1.08 - d * 0.5 : 0.68;
        const varSeed = hash2(Math.floor(u * 10), Math.floor(v * 14), seed);
        r = (c1[0] * (0.9 + varSeed * 0.16)) * shade;
        g = (c1[1] * (0.88 + varSeed * 0.16)) * shade;
        b = (c1[2] * (0.8 + varSeed * 0.2)) * shade;
      } else if (kind === 'strawberry') {
        const su = (u * 8 + (Math.floor(v * 8) % 2) * 0.5) % 1;
        const sv = (v * 8) % 1;
        const seedDot = Math.hypot(su - 0.5, sv - 0.5) < 0.13;
        if (seedDot) {
          r = 242; g = 212; b = 104;
        } else {
          const grad = 0.8 + (1 - v) * 0.35 + (ns - 0.5) * 0.1;
          r = c1[0] * grad; g = c1[1] * grad; b = c1[2] * grad;
        }
      } else if (kind === 'stripe') {
        const band = Math.sin(v * Math.PI * 10) > 0;
        const t = band ? 1 : 0.82;
        const ridge = Math.sin(u * Math.PI * 12) * 0.08;
        r = (c1[0] * t + c2[0] * (1 - t)) * (1 + ridge);
        g = (c1[1] * t + c2[1] * (1 - t)) * (1 + ridge);
        b = (c1[2] * t + c2[2] * (1 - t)) * (1 + ridge);
      } else if (kind === 'label') {
        // Bottle/can/sack texture with crisp colored label wrap
        const inLabel = v > 0.30 && v < 0.72;
        const edge = Math.abs(v - 0.30) < 0.03 || Math.abs(v - 0.72) < 0.03;
        const spot = Math.hypot(u - 0.5, v - 0.51) < 0.12;
        const grain = (ns - 0.5) * 10;
        if (edge) { r = c3[0]; g = c3[1]; b = c3[2]; }
        else if (inLabel && spot) { r = c2[0]; g = c2[1]; b = c2[2]; }
        else if (inLabel) { r = 246 + grain; g = 240 + grain; b = 224 + grain; }
        else { r = c1[0] + grain; g = c1[1] + grain; b = c1[2] + grain; }
      } else if (kind === 'screen') {
        // Trading kiosk glowing terminal chart screen
        const grid = (x % 8 === 0 || y % 8 === 0);
        const cx = Math.floor(u * 12);
        const barH = 0.25 + hash2(cx, 2, seed) * 0.5;
        const isUp = cx % 3 !== 1;
        const inBar = Math.abs(v - (0.55 - barH * 0.35)) < barH * 0.28 && (u * 12) % 1 > 0.2 && (u * 12) % 1 < 0.8;
        if (inBar) {
          if (isUp) { r = 240; g = 101; b = 104; } else { r = 78; g = 201; b = 133; }
        } else if (grid) {
          r = 28; g = 56; b = 50;
        } else {
          r = 12; g = 26; b = 24;
        }
      } else if (kind === 'gingham') {
        const gu = Math.floor(u * 8) % 2;
        const gv = Math.floor(v * 8) % 2;
        const s = gu + gv;
        if (s === 0) { r = 248; g = 244; b = 238; }
        else if (s === 1) { r = (c1[0] + 248) * 0.5; g = (c1[1] + 244) * 0.5; b = (c1[2] + 238) * 0.5; }
        else { r = c1[0]; g = c1[1]; b = c1[2]; }
      } else {
        // Organic speckled noise (fruit/vegetable/soil/fabric)
        const speckle = (ns - 0.5) * (opts.noise ?? 28);
        const grad = 0.9 + (1 - v) * 0.16;
        r = c1[0] * grad + speckle;
        g = c1[1] * grad + speckle;
        b = c1[2] * grad + speckle;
      }

      rgba[idx] = clampByte(r);
      rgba[idx + 1] = clampByte(g);
      rgba[idx + 2] = clampByte(b);
      rgba[idx + 3] = clampByte(a);
    }
  }
  return encodePNG(size, size, rgba);
}

// ============================================================
// Minimal Three.js -> GLB 2.0 Serializer (Zero DOM Dependency!)
// ============================================================
function align4(n) {
  return (n + 3) & ~3;
}

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function colorToRgba(hexOrColor, alpha = 1) {
  if (typeof hexOrColor === 'string') {
    const [r, g, b] = hexToRgb(hexOrColor);
    return [srgbToLinear(r / 255), srgbToLinear(g / 255), srgbToLinear(b / 255), alpha];
  }
  if (typeof hexOrColor === 'number') {
    const r = (hexOrColor >> 16) & 255;
    const g = (hexOrColor >> 8) & 255;
    const b = hexOrColor & 255;
    return [srgbToLinear(r / 255), srgbToLinear(g / 255), srgbToLinear(b / 255), alpha];
  }
  return [1, 1, 1, alpha];
}

export class GlbBuilder {
  constructor(name = 'model') {
    this.name = name;
    this.chunks = [];
    this.byteOffset = 0;
    this.bufferViews = [];
    this.accessors = [];
    this.images = [];
    this.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
    this.textures = [];
    this.materials = [];
    this.meshes = [];
    this.nodes = [];
    this.materialCache = new Map();
    this.textureCache = new Map();
  }

  _appendBuffer(typedArrayOrBuffer, target = undefined) {
    const buf = Buffer.isBuffer(typedArrayOrBuffer)
      ? typedArrayOrBuffer
      : Buffer.from(typedArrayOrBuffer.buffer, typedArrayOrBuffer.byteOffset, typedArrayOrBuffer.byteLength);
    const pad = align4(this.byteOffset) - this.byteOffset;
    if (pad > 0) {
      this.chunks.push(Buffer.alloc(pad));
      this.byteOffset += pad;
    }
    const bv = { buffer: 0, byteOffset: this.byteOffset, byteLength: buf.length };
    if (target !== undefined) bv.target = target;
    const idx = this.bufferViews.length;
    this.bufferViews.push(bv);
    this.chunks.push(buf);
    this.byteOffset += buf.length;
    return idx;
  }

  _addAccessor(arr, componentType, type, count, computeBounds = false) {
    const target = type === 'SCALAR' ? 34963 : 34962;
    const bv = this._appendBuffer(arr, target);
    const acc = { bufferView: bv, componentType, count, type };
    if (computeBounds) {
      const comps = type === 'VEC3' ? 3 : type === 'VEC2' ? 2 : 1;
      const min = new Array(comps).fill(Infinity);
      const max = new Array(comps).fill(-Infinity);
      for (let i = 0; i < count; i++) {
        for (let c = 0; c < comps; c++) {
          const val = arr[i * comps + c];
          if (val < min[c]) min[c] = val;
          if (val > max[c]) max[c] = val;
        }
      }
      acc.min = min;
      acc.max = max;
    }
    const idx = this.accessors.length;
    this.accessors.push(acc);
    return idx;
  }

  addTexture(key, pngBuffer) {
    if (this.textureCache.has(key)) return this.textureCache.get(key);
    const bv = this._appendBuffer(pngBuffer);
    const imgIdx = this.images.length;
    this.images.push({ bufferView: bv, mimeType: 'image/png' });
    const texIdx = this.textures.length;
    this.textures.push({ sampler: 0, source: imgIdx });
    this.textureCache.set(key, texIdx);
    return texIdx;
  }

  addMaterial(def) {
    const key = JSON.stringify(def);
    if (this.materialCache.has(key)) return this.materialCache.get(key);
    const alpha = def.opacity ?? 1;
    const pbr = {
      baseColorFactor: def.texture ? [1, 1, 1, alpha] : colorToRgba(def.color ?? '#ffffff', alpha),
      metallicFactor: def.metalness ?? 0.0,
      roughnessFactor: def.roughness ?? 0.72
    };
    if (def.texture) {
      pbr.baseColorTexture = { index: this.addTexture(def.texture.key, def.texture.png) };
    }
    const mat = {
      name: def.name || `mat_${this.materials.length}`,
      pbrMetallicRoughness: pbr
    };
    if (def.emissive) {
      const [r, g, b] = colorToRgba(def.emissive, 1);
      const intensity = def.emissiveIntensity ?? 1;
      mat.emissiveFactor = [Math.min(1, r * intensity), Math.min(1, g * intensity), Math.min(1, b * intensity)];
    }
    if (def.doubleSided) mat.doubleSided = true;
    if (alpha < 0.999) mat.alphaMode = 'BLEND';
    const idx = this.materials.length;
    this.materials.push(mat);
    this.materialCache.set(key, idx);
    return idx;
  }

  addMeshFromThree(geometry, materialDef, transform = {}, nodeName = undefined) {
    if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
    const pos = geometry.getAttribute('position');
    const nrm = geometry.getAttribute('normal');
    const uv = geometry.getAttribute('uv');
    const idxAttr = geometry.getIndex();

    const posArr = new Float32Array(pos.array);
    const nrmArr = new Float32Array(nrm.array);
    const posAcc = this._addAccessor(posArr, 5126, 'VEC3', pos.count, true);
    const nrmAcc = this._addAccessor(nrmArr, 5126, 'VEC3', nrm.count, false);

    const attributes = { POSITION: posAcc, NORMAL: nrmAcc };
    if (uv) {
      const uvArr = new Float32Array(uv.array);
      attributes.TEXCOORD_0 = this._addAccessor(uvArr, 5126, 'VEC2', uv.count, false);
    }

    const prim = { attributes, material: this.addMaterial(materialDef), mode: 4 };
    if (idxAttr) {
      const needsU32 = pos.count > 65535;
      const indArr = needsU32 ? new Uint32Array(idxAttr.array) : new Uint16Array(idxAttr.array);
      prim.indices = this._addAccessor(indArr, needsU32 ? 5125 : 5123, 'SCALAR', indArr.length, false);
    }

    const meshIdx = this.meshes.length;
    this.meshes.push({ name: nodeName || `mesh_${meshIdx}`, primitives: [prim] });

    const node = { name: nodeName || `node_${this.nodes.length}`, mesh: meshIdx };
    if (transform.position) node.translation = transform.position;
    if (transform.scale) node.scale = Array.isArray(transform.scale) ? transform.scale : [transform.scale, transform.scale, transform.scale];
    if (transform.rotation) {
      // Euler XYZ (radians) -> quaternion [x, y, z, w]
      const [rx, ry, rz] = transform.rotation;
      const cx = Math.cos(rx / 2), sx = Math.sin(rx / 2);
      const cy = Math.cos(ry / 2), sy = Math.sin(ry / 2);
      const cz = Math.cos(rz / 2), sz = Math.sin(rz / 2);
      node.rotation = [
        sx * cy * cz + cx * sy * sz,
        cx * sy * cz - sx * cy * sz,
        cx * cy * sz + sx * sy * cz,
        cx * cy * cz - sx * sy * sz
      ];
    }
    const nodeIdx = this.nodes.length;
    this.nodes.push(node);
    return nodeIdx;
  }

  addGroup(name, childIndices, transform = {}) {
    const node = { name, children: childIndices };
    if (transform.position) node.translation = transform.position;
    if (transform.scale) node.scale = Array.isArray(transform.scale) ? transform.scale : [transform.scale, transform.scale, transform.scale];
    if (transform.rotation) {
      const [rx, ry, rz] = transform.rotation;
      const cx = Math.cos(rx / 2), sx = Math.sin(rx / 2);
      const cy = Math.cos(ry / 2), sy = Math.sin(ry / 2);
      const cz = Math.cos(rz / 2), sz = Math.sin(rz / 2);
      node.rotation = [
        sx * cy * cz + cx * sy * sz,
        cx * sy * cz - sx * cy * sz,
        cx * cy * sz + sx * sy * cz,
        cx * cy * cz - sx * sy * sz
      ];
    }
    const idx = this.nodes.length;
    this.nodes.push(node);
    return idx;
  }

  toGLB(rootNodeIndices = null) {
    const roots = rootNodeIndices || this.nodes.map((_, i) => i);
    // Pad BIN chunk to 4 bytes
    const binPad = align4(this.byteOffset) - this.byteOffset;
    if (binPad > 0) {
      this.chunks.push(Buffer.alloc(binPad));
      this.byteOffset += binPad;
    }
    const binBuf = Buffer.concat(this.chunks);

    const gltf = {
      asset: { version: '2.0', generator: 'nymy-3d-glb-generator' },
      scene: 0,
      scenes: [{ name: this.name, nodes: roots }],
      nodes: this.nodes,
      meshes: this.meshes,
      materials: this.materials,
      accessors: this.accessors,
      bufferViews: this.bufferViews,
      buffers: [{ byteLength: binBuf.length }]
    };
    if (this.images.length) {
      gltf.images = this.images;
      gltf.samplers = this.samplers;
      gltf.textures = this.textures;
    }

    let jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
    const jsonPad = align4(jsonBuf.length) - jsonBuf.length;
    if (jsonPad > 0) {
      jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]); // space pad JSON chunk
    }

    const totalLength = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
    const header = Buffer.alloc(12);
    header.writeUInt32LE(0x46546c67, 0); // "glTF"
    header.writeUInt32LE(2, 4);
    header.writeUInt32LE(totalLength, 8);

    const jsonHeader = Buffer.alloc(8);
    jsonHeader.writeUInt32LE(jsonBuf.length, 0);
    jsonHeader.writeUInt32LE(0x4e4f534a, 4); // "JSON"

    const binHeader = Buffer.alloc(8);
    binHeader.writeUInt32LE(binBuf.length, 0);
    binHeader.writeUInt32LE(0x004e4942, 4); // "BIN\0"

    return Buffer.concat([header, jsonHeader, jsonBuf, binHeader, binBuf]);
  }

  writeFile(outPath, rootNodeIndices = null) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    const buf = this.toGLB(rootNodeIndices);
    fs.writeFileSync(outPath, buf);
    return buf.length;
  }
}
