import { readFileSync } from "node:fs";
import { join } from "node:path";

export function animatedCompressedShowroomFixture() {
  const root = join(process.cwd(), "tests", "fixtures", "showroom");
  const source = JSON.parse(readFileSync(join(root, "box-draco.json"), "utf8"));
  const chunks: Buffer[] = [readFileSync(join(root, "box-draco.bin"))];
  const views = [...source.bufferViews];
  const accessors = [...source.accessors];
  let offset = chunks[0].length;
  const append = (data: Uint16Array | Float32Array | Uint8Array) => {
    const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length });
    const padding = Buffer.alloc((4 - bytes.length % 4) % 4);
    chunks.push(bytes, padding);
    offset += bytes.length + padding.length;
    return views.length - 1;
  };
  const accessor = (data: Float32Array | Uint16Array, type: string, count: number, limits = {}) => {
    accessors.push({ bufferView: append(data), componentType: data instanceof Float32Array ? 5126 : 5123, count, type, ...limits });
    return accessors.length - 1;
  };
  const image = append(readFileSync(join(root, "dot-color.ktx2")));
  const position = accessor(new Float32Array([-0.54,-0.04,0, 0.54,-0.04,0, 0.54,0.65,0, -0.54,0.65,0]), "VEC3", 4,
    { min: [-0.54,-0.04,0], max: [0.54,0.65,0] });
  const normals = accessor(new Float32Array([0,0,1, 0,0,1, 0,0,1, 0,0,1]), "VEC3", 4);
  const uv = accessor(new Float32Array([0,0, 1,0, 1,1, 0,1]), "VEC2", 4);
  const indices = accessor(new Uint16Array([0,1,2, 0,2,3]), "SCALAR", 6);
  const time = accessor(new Float32Array([0, 1, 2]), "SCALAR", 3, { min: [0], max: [2] });
  const rise = accessor(new Float32Array([0,0.55,0.38, 0,1.12,0.38, 0,0.55,0.38]), "VEC3", 3);
  const sway = accessor(new Float32Array([0,0,0,1, 0,0.7071068,0,0.7071068, 0,0,0,1]), "VEC4", 3);
  const gltf = {
    asset: { version: "2.0", generator: "AIGC Studio isolated showroom test fixture" },
    scene: 0, scenes: [{ nodes: [0, 1] }],
    nodes: [
      { mesh: 0, name: "Stone base", scale: [1.9, 0.65, 1.3] },
      { mesh: 1, name: "Texture plate", translation: [0,0.55,0.38] },
    ],
    meshes: [source.meshes[0], { primitives: [{ attributes: { POSITION: position, NORMAL: normals, TEXCOORD_0: uv }, indices, material: 1 }] }],
    materials: [
      { name: "Amber alloy", pbrMetallicRoughness: { baseColorFactor: [0.64,0.30,0.10,1], metallicFactor: 0.44, roughnessFactor: 0.28 } },
      { name: "Textured composite", doubleSided: true, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0.05, roughnessFactor: 0.52 } },
    ],
    textures: [{ extensions: { KHR_texture_basisu: { source: 0 } } }],
    images: [{ bufferView: image, mimeType: "image/ktx2" }],
    extensionsRequired: ["KHR_draco_mesh_compression", "KHR_texture_basisu"],
    extensionsUsed: ["KHR_draco_mesh_compression", "KHR_texture_basisu"],
    animations: [
      { name: "Lift", samplers: [{ input: time, output: rise }], channels: [{ sampler: 0, target: { node: 1, path: "translation" } }] },
      { name: "Turn", samplers: [{ input: time, output: sway }], channels: [{ sampler: 0, target: { node: 1, path: "rotation" } }] },
    ],
    buffers: [{ byteLength: offset }], bufferViews: views, accessors,
  };
  const text = Buffer.from(JSON.stringify(gltf));
  const json = Buffer.concat([text, Buffer.alloc((4 - text.length % 4) % 4, 0x20)]);
  const binary = Buffer.concat(chunks);
  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + json.length + binary.length, 8);
  header.writeUInt32LE(json.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binary.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, json, binHeader, binary]);
}
