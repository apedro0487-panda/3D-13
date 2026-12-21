import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UNIT_TYPES, GENERALS } from '../shared/rules.js';
import { parseGlb } from '../shared/glb-parser.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const modelDir = path.join(root, 'public', 'assets', 'models');
const files = (await readdir(modelDir)).filter(name => name.endsWith('.glb'));
assert.ok(files.length >= 22, `Expected at least 22 individual GLB assets, found ${files.length}`);
const fileSet = new Set(files);

for (const name of files) {
  const filePath = path.join(modelDir, name);
  const buffer = await readFile(filePath);
  assert.ok(buffer.length >= 20, `${name}: GLB is too short`);
  assert.equal(buffer.readUInt32LE(0), 0x46546c67, `${name}: invalid GLB magic`);
  assert.equal(buffer.readUInt32LE(4), 2, `${name}: expected GLB 2.0`);
  assert.equal(buffer.readUInt32LE(8), buffer.length, `${name}: declared length mismatch`);
  const jsonChunkLength = buffer.readUInt32LE(12);
  assert.equal(buffer.readUInt32LE(16), 0x4e4f534a, `${name}: JSON chunk missing`);
  const gltf = JSON.parse(buffer.subarray(20, 20 + jsonChunkLength).toString('utf8').replace(/[\0 ]+$/g, ''));
  assert.equal(gltf.asset?.version, '2.0', `${name}: invalid glTF asset version`);
  assert.ok(Array.isArray(gltf.meshes) && gltf.meshes.length, `${name}: no meshes found`);
  const parsedMeshes = parseGlb(buffer);
  assert.ok(parsedMeshes.length > 0, `${name}: parser returned no meshes`);
  const vertices = parsedMeshes.flat();
  assert.ok(vertices.length > 0 && vertices.length % 3 === 0, `${name}: invalid triangle vertex count`);
  for (const vertex of vertices) {
    assert.equal(vertex.p.length, 3, `${name}: invalid position`);
    assert.ok(vertex.p.every(Number.isFinite), `${name}: non-finite vertex position`);
    assert.ok(vertex.c.every(value => Number.isFinite(value) && value >= 0 && value <= 1), `${name}: invalid vertex color`);
  }
  const fileStat = await stat(filePath);
  assert.equal(fileStat.size, buffer.length);
}

for (const [key, def] of Object.entries(UNIT_TYPES)) {
  for (const faction of ['roman', 'greek']) {
    const model = def.model?.[faction];
    if (model && model !== 'procedural-horse') assert.ok(fileSet.has(model), `${key} ${faction} model missing: ${model}`);
  }
  for (const model of def.supportModels || []) assert.ok(fileSet.has(model), `${key} support model missing: ${model}`);
}
assert.ok(fileSet.has('Ancient_Battle_Asset_Collection.glb'));
assert.equal(GENERALS.length, 30);
console.log(`3D asset integrity test: PASS (${files.length} GLB files, ${GENERALS.length} commanders)`);
