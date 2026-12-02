import { copyFile, mkdir } from "node:fs/promises";

const three = new URL("../node_modules/three/examples/jsm/libs/", import.meta.url);
const target = new URL("../public/showroom/decoders/", import.meta.url);
const files = {
  draco: ["draco_decoder.wasm", "draco_wasm_wrapper.js", "draco_decoder.js"],
  basis: ["basis_transcoder.wasm", "basis_transcoder.js"],
};
for (const [codec, entries] of Object.entries(files)) {
  const output = new URL(`${codec}/`, target);
  await mkdir(output, { recursive: true });
  await Promise.all(entries.map((file) => copyFile(new URL(`${codec === "draco" ? "draco/gltf" : "basis"}/${file}`, three), new URL(file, output))));
}
