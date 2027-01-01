import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, writeFile, access } from "node:fs/promises";

// Keep the optional renderer isolated from the app's lockfile. Its peer import
// resolves to the same Three.js module as the rest of the scene.
const dir = "water-engine";
const version = "0.4.4";
const entry = dir + "/entry.js";
const npm = process.env.npm_execpath;
async function install(source) {
  const args = [
    "install",
    "--prefix",
    dir,
    "--legacy-peer-deps",
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
    "--fetch-retries=0",
    "--fetch-timeout=10000",
    "--save-exact",
    source,
  ];
  await promisify(execFile)(
    npm ? process.execPath : "npm",
    npm ? [npm, ...args] : args,
    { timeout: 20000 },
  );
}
export async function setupWater() {
  await mkdir(dir, { recursive: true });
  try {
    await access(dir + "/node_modules/cozywater/package.json");
  } catch {
    try {
      await install("cozywater@" + version);
    } catch {
      await install(
        "https://github.com/LeanEntropy/cozywater/releases/download/v" +
          version +
          "/cozywater-" +
          version +
          ".tgz",
      );
    }
  }
  await writeFile(entry, 'export { Water } from "cozywater";\n');
}
