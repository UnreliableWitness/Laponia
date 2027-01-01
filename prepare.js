import { setupWater } from "./setup-water.js";
const waterInstall = setupWater().catch((e) =>
  console.warn("Cozy Water unavailable, using Laponia water.", e.code),
);
import { mkdir, writeFile, access } from "node:fs/promises";
const headers = {
  "User-Agent": "Laponia-Alesjaure/1.0 (Three.js local map preview)",
};
async function request(url) {
  if (
    !url.startsWith("https://api.polyhaven.com/") &&
    !url.startsWith("https://dl.polyhaven.org/")
  )
    throw Error("Unknown texture host");
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error(response.status);
  return response;
}
await mkdir("scans", { recursive: true });
await Promise.all(
  ["weathered_planks", "mossy_rock"].map(async (name) => {
    try {
      let files;
      for (const key of ["nor_gl", "rough"]) {
        const file = "scans/" + name + "_" + key + ".jpg";
        if (
          await access(file).then(
            () => true,
            () => false,
          )
        )
          continue;
        files ??= await (
          await request("https://api.polyhaven.com/files/" + name)
        ).json();
        const map = Object.entries(files).find(
          ([k]) => k.toLowerCase() === key,
        )?.[1];
        const { url } = map["2k"].jpg;
        const data = Buffer.from(await (await request(url)).arrayBuffer());
        if (data[0] !== 255 || data[1] !== 216) throw Error("Invalid JPEG");
        await writeFile(file, data);
      }
    } catch (error) {
      console.warn(
        name,
        "using procedural fallback:",
        error.cause?.code || error.message,
      );
    }
  }),
);

import { terrainCells } from "./region.js";
import { tileURL } from "./data.js";
import { mapURL, features, corridorBounds } from "./geography.js";
async function cache(file, url, parse) {
  if (
    await access(file).then(
      () => true,
      () => false,
    )
  )
    return;
  try {
    const response = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw Error(response.status);
    await writeFile(file, await parse(response));
  } catch (error) {
    console.warn(
      file,
      "will load in browser:",
      error.cause?.code || error.message,
    );
  }
}
await Promise.all([
  ...terrainCells.map(([x, y]) =>
    cache("scans/" + x + "-" + y + ".png", tileURL(x, y), async (response) => {
      const bytes = Buffer.from(await response.arrayBuffer());
      if (
        bytes.toString("ascii", 1, 4) !== "PNG" ||
        bytes.readUInt32BE(16) !== 256 ||
        bytes.readUInt32BE(20) !== 256
      )
        throw Error("Invalid elevation tile");
      return bytes;
    }),
  ),
  ...[
    ["map", undefined],
    ["corridor", corridorBounds],
  ].map(([name, bbox]) =>
    cache("scans/" + name + ".json", mapURL(bbox), async (response) => {
      const data = await response.json();
      if (data.remark || !data.elements?.length)
        throw Error("Incomplete Overpass response");
      return JSON.stringify(features(data.elements));
    }),
  ),
]);
await waterInstall;

import { stops } from "./region.js";
const hutsQuery =
  "[out:json][timeout:15];(" +
  stops
    .map((s) => "way[building](around:310," + s.lat + "," + s.lon + ");")
    .join("") +
  ");out geom;";
await cache(
  "scans/buildings.json",
  "https://overpass-api.de/api/interpreter?data=" +
    encodeURIComponent(hutsQuery),
  async (response) => {
    const result = await response.json();
    if (!result.elements?.length) throw Error("Missing building data");
    return JSON.stringify(result.elements);
  },
);
