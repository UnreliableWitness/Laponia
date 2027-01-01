import test from "node:test";
import assert from "node:assert/strict";
import {
  horizonPanels,
  terrainCells,
  panels,
  regionCells,
  stops,
  covers,
} from "./region.js";
import { tileGrid } from "./data.js";
import { panelGeometry } from "./atlas.js";
test("corridor contains all huts and deduplicates all source tiles", () => {
  assert.equal(panels.length, 6);
  assert.equal(regionCells.length, 20);
  for (const s of stops)
    assert.equal(panels.filter((p) => covers(p, ...s.position)).length, 1);
  for (const { x, z } of panels) {
    const grid = tileGrid(x, z);
    assert.ok(
      grid.cells.every(([i, j]) => i - grid.left < 3 && j - grid.top < 3),
    );
  }
});
test("adjacent mixed-resolution panels share the full edge, including UVs", () => {
  const height = (x, z) => Math.sin(x * 13 + z * 14) * 0.23;
  const a = panelGeometry({ x: -10, z: 0, height }, 80).attributes;
  const b = panelGeometry({ x: 0, z: 0, height }, 320).attributes;
  for (let j = 0; j <= 320; j++) {
    const k = Math.floor(j / 4) * 81 + 80;
    const f = (j % 4) / 4;
    const y =
      a.position.getY(k) * (1 - f) +
      a.position.getY(Math.min(k + 81, 6560)) * f;
    assert.ok(Math.abs(y - b.position.getY(j * 321)) < 1e-6);
    assert.equal(a.uv.getX(k), b.uv.getX(j * 321));
  }
});

import { footprints } from "./region.js";
test("nearby footprint centers and long axes are measured in map units", () => {
  const { lat, lon } = stops[0];
  const geometry = [
    [0, 0],
    [0.0005, 0],
    [0.0005, 0.0001],
    [0, 0.0001],
    [0, 0],
  ].map(([u, v]) => ({ lat: lat + v, lon: lon + u }));
  const building = { geometry, tags: { building: "hut" } };
  const [model] = footprints(stops[0], [building]);
  assert.ok(Math.abs(model.x - 0.0104) < 0.0001);
  assert.ok(Math.abs(model.depth - 0.0111) < 0.0001);
  assert.equal(footprints(stops[1], [building]).length, 0);
});

test("distant terrain surrounds the corridor with one continuous 10 km border", () => {
  const all = [...panels, ...horizonPanels];
  assert.equal(all.length, 20);
  for (let x = -20; x <= 10; x += 10)
    for (let z = -10; z <= 30; z += 10)
      assert.equal(all.filter((p) => p.x === x && p.z === z).length, 1);
  const cached = new Set(terrainCells.map((c) => c.join()));
  for (const p of all)
    for (const cell of tileGrid(p.x, p.z).cells)
      assert.ok(cached.has(cell.join()));
});
