import { lstat, mkdir, realpath, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { loadStaticAssets } from "../src/Http/static-assets.js";

const assets = await loadStaticAssets();
const root = await realpath(new URL("../", import.meta.url));
const output = join(root, "dist");
try {
  const prior = await lstat(output);
  if (!prior.isDirectory() || await realpath(output) !== output) {
    throw Error("Expected dist/ to be a directory inside the project");
  }
  await rm(output, { recursive: true });
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

for (const [route, [, bytes]] of assets) {
  const file = join(output, route.slice(1) + (route.endsWith("/") ? "index.html" : ""));
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, bytes);
}
console.log(`Built ${assets.size} web files in dist/`);
