import { mkdir, writeFile } from "node:fs/promises";
// Original geometry-only octahedron. Explicit test fixture, not a portfolio asset.
const positions = new Float32Array([1,0,0, -1,0,0, 0,1,0, 0,-1,0, 0,0,1, 0,0,-1]);
const indices = new Uint16Array([0,2,4, 4,2,1, 1,2,5, 5,2,0, 0,4,3, 4,1,3, 1,5,3, 5,0,3]);
const binary = Buffer.concat([Buffer.from(positions.buffer), Buffer.from(indices.buffer)]);
const gltf = {
  asset: { version: "2.0", generator: "AIGC Studio phase02 original test fixture" },
  scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: "VerificationOctahedron" }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
  materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.94,0.49,0.13,1], metallicFactor: 0, roughnessFactor: 0.75 } }],
  buffers: [{ byteLength: binary.length }],
  bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: positions.byteLength, target: 34962 }, { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength, target: 34963 }],
  accessors: [{ bufferView: 0, componentType: 5126, count: 6, type: "VEC3", min: [-1,-1,-1], max: [1,1,1] }, { bufferView: 1, componentType: 5123, count: indices.length, type: "SCALAR" }],
};
const text = Buffer.from(JSON.stringify(gltf));
const json = Buffer.concat([text, Buffer.alloc((4 - text.length % 4) % 4, 0x20)]);
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67,0); header.writeUInt32LE(2,4); header.writeUInt32LE(12+8+json.length+8+binary.length,8);
const jsonHeader = Buffer.alloc(8); jsonHeader.writeUInt32LE(json.length,0); jsonHeader.writeUInt32LE(0x4e4f534a,4);
const binaryHeader = Buffer.alloc(8); binaryHeader.writeUInt32LE(binary.length,0); binaryHeader.writeUInt32LE(0x004e4942,4);
await mkdir(new URL("../public/models/",import.meta.url),{recursive:true});
await writeFile(new URL("../public/models/verification.glb",import.meta.url),Buffer.concat([header,jsonHeader,json,binaryHeader,binary]));
console.log("Original GLB test fixture generated.");
