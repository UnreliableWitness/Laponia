import { project, lat, lon } from "./geography.js";
import { tileGrid } from "./data.js";

export const stops = [
  { name: "Alesjaure", lat, lon },
  {
    name: "Tjäktja",
    lat: 68.0515505,
    lon: 18.2416099,
  },
  { name: "Sälka", lat: 67.9466, lon: 18.2825 },
].map((hut) => ({ ...hut, position: project(hut) }));

export const panels = [0, 10, 20].flatMap((z) =>
  [0, -10].map((x) => ({ x, z })),
);
export const horizonPanels = [-10, 0, 10, 20, 30].flatMap((z) =>
  [-20, -10, 0, 10]
    .filter((x) => !panels.some((p) => p.x === x && p.z === z))
    .map((x) => ({ x, z })),
);
function cellsFor(panels) {
  return Array.from(
    new Map(
      panels
        .flatMap(({ x, z }) => tileGrid(x, z).cells)
        .map((pair) => [pair.join(), pair]),
    ).values(),
  );
}
export const regionCells = cellsFor(panels);
export const terrainCells = cellsFor([...panels, ...horizonPanels]);
export function covers(tile, x, z) {
  return Math.abs(tile.x - x) <= 5 && Math.abs(tile.z - z) <= 5;
}

// Artistic layouts; the coordinate of the first cabin is the mapped hut site.
export const layouts = [
  [
    [0, 0, 1],
    [-0.29, 0.135, 0.69],
    [-0.21, -0.19, 0.65],
  ],
  [
    [0, 0, 1],
    [-0.235, -0.18, 0.58],
  ],
  [
    [0, 0, 1],
    [0.31, -0.04, 0.8],
    [-0.29, 0.06, 0.65],
    [0.07, -0.24, 0.58],
  ],
];

export function footprints(stop, buildings) {
  const [x, z] = stop.position;
  const result = [];
  for (const { geometry, tags } of buildings) {
    if (!geometry?.length || tags?.amenity === "toilets") continue;
    const p = geometry.map(project);
    if (Math.hypot(p[0][0] - x, p[0][1] - z) > 0.18) continue;
    let longest = 0,
      angle = 0;
    for (let i = 1; i < p.length; i++) {
      const dx = p[i][0] - p[i - 1][0],
        dz = p[i][1] - p[i - 1][1];
      if (Math.hypot(dx, dz) > longest) {
        longest = Math.hypot(dx, dz);
        angle = Math.atan2(dz, dx);
      }
    }
    if (Math.cos(angle) < 0) angle += Math.PI;
    const cos = Math.cos(angle),
      sin = Math.sin(angle);
    const u = p.map(([a, b]) => (a - x) * cos + (b - z) * sin),
      v = p.map(([a, b]) => (b - z) * cos - (a - x) * sin);
    const center = (values) => (Math.min(...values) + Math.max(...values)) / 2;
    const width = Math.max(...u) - Math.min(...u),
      depth = Math.max(...v) - Math.min(...v);
    if (width < 0.005 || depth < 0.002) continue;
    result.push({
      x: center(u) * cos - center(v) * sin,
      z: center(u) * sin + center(v) * cos,
      width,
      depth,
      angle,
    });
  }
  return result.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
}
