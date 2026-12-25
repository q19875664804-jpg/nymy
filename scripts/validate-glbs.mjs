import fs from 'node:fs';
import path from 'node:path';

const MODELS_DIR = path.resolve('public/assets/models');
const manifestPath = path.join(MODELS_DIR, 'manifest.json');

if (!fs.existsSync(manifestPath)) {
  console.error('Missing manifest.json');
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const allPaths = new Set();

function collect(obj) {
  if (typeof obj === 'string') {
    if (obj.endsWith('.glb')) allPaths.add(obj);
    return;
  }
  if (obj && typeof obj === 'object') {
    for (const v of Object.values(obj)) collect(v);
  }
}
collect(manifest);

let totalBytes = 0;
let totalMeshes = 0;
let totalTriangles = 0;
let errors = 0;

for (const rel of allPaths) {
  const full = path.join('public', rel.replace(/^\//, ''));
  if (!fs.existsSync(full)) {
    console.error(`MISSING: ${rel}`);
    errors++;
    continue;
  }
  const buf = fs.readFileSync(full);
  totalBytes += buf.length;
  if (buf.length < 28) {
    console.error(`TOO SMALL: ${rel}`);
    errors++;
    continue;
  }
  const magic = buf.readUInt32LE(0);
  const version = buf.readUInt32LE(4);
  const length = buf.readUInt32LE(8);
  if (magic !== 0x46546c67 || version !== 2 || length !== buf.length) {
    console.error(`INVALID GLB HEADER: ${rel} (magic=${magic.toString(16)}, ver=${version}, len=${length}/${buf.length})`);
    errors++;
    continue;
  }
  const jsonLen = buf.readUInt32LE(12);
  const jsonType = buf.readUInt32LE(16);
  if (jsonType !== 0x4e4f534a) {
    console.error(`BAD JSON CHUNK: ${rel}`);
    errors++;
    continue;
  }
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binOff = 20 + jsonLen;
  const binLen = buf.readUInt32LE(binOff);
  const binType = buf.readUInt32LE(binOff + 4);
  if (binType !== 0x004e4942 || binOff + 8 + binLen !== buf.length) {
    console.error(`BAD BIN CHUNK: ${rel}`);
    errors++;
    continue;
  }
  if (!gltf.meshes?.length || !gltf.nodes?.length || !gltf.accessors?.length) {
    console.error(`EMPTY SCENE: ${rel}`);
    errors++;
    continue;
  }
  totalMeshes += gltf.meshes.length;
  for (const m of gltf.meshes) {
    for (const p of m.primitives) {
      if (p.attributes.POSITION === undefined || p.attributes.NORMAL === undefined) {
        console.error(`MISSING POSITION/NORMAL: ${rel}`);
        errors++;
      }
      const accPos = gltf.accessors[p.attributes.POSITION];
      if (!accPos.min || !accPos.max) {
        console.error(`MISSING MIN/MAX BOUNDS: ${rel}`);
        errors++;
      }
      if (p.indices !== undefined) {
        totalTriangles += gltf.accessors[p.indices].count / 3;
      } else {
        totalTriangles += accPos.count / 3;
      }
    }
  }
}

console.log(`Validated ${allPaths.size} GLB files | ${(totalBytes / 1024 / 1024).toFixed(2)} MB total | ${totalMeshes} meshes | ${Math.round(totalTriangles).toLocaleString()} triangles | ${errors} errors`);
if (errors > 0) process.exit(1);
