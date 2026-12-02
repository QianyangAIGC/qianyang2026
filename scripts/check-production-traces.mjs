import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

const output = ".next";
const manifests = (await readdir(output, { recursive: true })).filter((file) =>
  file.endsWith(".nft.json") && file.split(/[\\/]/)[0] !== "dev");
if (!manifests.length) throw new Error("Next.js production traces were not generated.");

const excluded = /^(?:\.local(?:-acceptance)?|\.env(?:\..*)?|test-results|playwright-report)$/i;
const blocked = [];
for (const file of manifests) {
  const { files } = JSON.parse(await readFile(join(output, file), "utf8"));
  const entries = files.filter((source) => source.split(/[\\/]/).some((segment) => excluded.test(segment)));
  if (entries.length) blocked.push(`${file} (${entries.length})`);
}
if (blocked.length) throw new Error(`Local-only files are still referenced by production traces:\n${blocked.join("\n")}`);
console.log(`Verified ${manifests.length} production traces.`);
