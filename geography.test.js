import test from "node:test";
import assert from "node:assert/strict";
import { lat, lon, project, features, rings } from "./geography.js";
const a = { lat, lon },
  b = { lat: lat + 0.01, lon },
  c = { lat, lon: lon + 0.01 };
test("scene center, north and east match terrain tile orientation", () => {
  assert.deepEqual(project(a), [0, 0]);
  assert.ok(Math.abs(project(b)[1] + 1.114) < 0.002);
  assert.ok(Math.abs(project(c)[0] - 0.415) < 0.002);
});
test("joins reversed boundaries and drops incomplete rings", () => {
  assert.equal(
    rings([
      [a, b],
      [a, c],
      [b, c],
    ]).length,
    1,
  );
  assert.equal(
    rings([
      [a, b],
      [b, c],
    ]).length,
    0,
  );
});
test("keeps islands as holes, excludes duplicate shores and separates routes", () => {
  const geometry = [a, b, c, a];
  const island = geometry.map((p) => ({
    lat: lat + 0.001 + (p.lat - lat) * 0.2,
    lon: lon + 0.001 + (p.lon - lon) * 0.2,
  }));
  const result = features([
    { type: "way", id: 1, tags: { natural: "water" }, geometry },
    {
      type: "relation",
      members: [
        { type: "way", role: "outer", ref: 1, geometry },
        { type: "way", role: "inner", ref: 2, geometry: island },
      ],
    },
    { type: "way", id: 3, tags: { waterway: "river" }, geometry: [a, c] },
    { type: "way", id: 4 },
    { type: "way", id: 4, geometry: [a, b] },
  ]);
  assert.deepEqual(result, {
    lakes: [[geometry, island]],
    streams: [[a, c]],
    trails: [[a, b]],
    roads: [],
    paths: [],
    falls: [],
  });
});

test("Terrarium mosaics decode elevation across tile seams and scene edges", async (t) => {
  const { elevations } = await import("./data.js");
  const pixels = new Uint8ClampedArray(768 * 768 * 4);
  const tiles = new Set();
  const ctx = {
    drawImage(img, left, top) {
      for (let y = 0; y < 256; y++)
        for (let x = 0; x < 256; x++) {
          const i = ((top + y) * 768 + left + x) * 4;
          const packed = 32768 + 650 + left + x + top + y;
          pixels[i] = packed >> 8;
          pixels[i + 1] = packed & 255;
          pixels[i + 2] = 128;
        }
    },
    getImageData: () => ({ data: pixels }),
  };
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  globalThis.createImageBitmap = async () => ({ close() {} });
  t.after(() => {
    delete globalThis.document;
    delete globalThis.createImageBitmap;
  });
  t.mock.method(globalThis, "fetch", async (url) => {
    tiles.add(url);
    return { ok: true, blob: async () => new Blob() };
  });
  const height = await elevations();
  assert.equal(tiles.size, 4);
  const slope = (0.001 * 524288) / (40075 * Math.cos((lat * Math.PI) / 180));
  for (const x of [-5, 0, 5.04])
    for (const z of [-5, 0, 5.04]) {
      assert.ok(Math.abs(height(x, z) - height(0, 0) - (x + z) * slope) < 1e-8);
    }
  assert.ok(Math.abs(height(0, 0) / 0.001 - 458.511) < 0.002);
});
test("roads, local paths and named trails stay separate, falls clipped to the map", () => {
  const line = (id, highway, name) => ({
    type: "way",
    id,
    tags: { highway, name },
    geometry: [a, b],
  });
  const map = features([
    line(1, "track"),
    line(2, "path"),
    line(3, "path", "Kungsleden"),
    { type: "node", ...a, tags: { waterway: "waterfall" } },
    { type: "node", lat: 67, lon, tags: { waterway: "waterfall" } },
  ]);
  assert.deepEqual(map.falls, [{ x: 0, z: 0, name: "Waterfall" }]);
  for (const key of ["roads", "paths", "trails"])
    assert.equal(map[key].length, 1);
});

import { basinLevel, contains } from "./limnology.js";
test("basin level ignores outliers and excludes islands", () => {
  const polygon = [
    [
      [0, -2],
      [1, -2],
      [1, 0],
      [0, 0],
    ],
    [
      [0.35, -1.7],
      [0.45, -1.7],
      [0.45, -1],
      [0.35, -1],
    ],
  ];
  const inside = (x, z) => contains(polygon, x, z);
  assert.equal(inside(0.4, -1.2), false);
  assert.equal(inside(0.55, -1.13), true);
  assert.equal(
    basinLevel((x) => (x > 0.85 ? 0.5 : 0.126), inside),
    0.126,
  );
  assert.equal(
    basinLevel(
      () => 0,
      () => false,
    ),
    undefined,
  );
});
