import { contains } from "./limnology.js";
export const lat = 68.1366,
  lon = 18.4146;
const radians = Math.PI / 180;
const mercator = (y) => Math.asinh(Math.tan(y * radians));
const radius = (40075 * Math.cos(lat * radians)) / (2 * Math.PI);
export function project(p) {
  return [
    (p.lon - lon) * radians * radius,
    (mercator(lat) - mercator(p.lat)) * radius,
  ];
}

const same = (a, b) => a.lat === b.lat && a.lon === b.lon;
// OSM shorelines can be split into ways, each with its own direction.
// Never close a partial shoreline with a straight line across the valley.
export function rings(ways) {
  const remaining = ways.filter((w) => w?.length > 1);
  const polygons = [];
  while (remaining.length) {
    let chain = remaining.pop();
    while (!same(chain[0], chain.at(-1))) {
      const end = chain.at(-1);
      const i = remaining.findIndex(
        (w) => same(w[0], end) || same(w.at(-1), end),
      );
      if (i < 0) break;
      const next = remaining.splice(i, 1)[0];
      chain = chain.concat(
        (same(next[0], end) ? next : next.slice().reverse()).slice(1),
      );
    }
    if (chain.length >= 4 && same(chain[0], chain.at(-1))) polygons.push(chain);
  }
  return polygons;
}

export function features(elements) {
  const roads = [],
    paths = [],
    falls = [];
  const king = new Set(
    elements.filter((e) => e.type === "way" && !e.geometry).map((e) => e.id),
  );
  const lakes = [],
    streams = [],
    trails = new Map(),
    members = new Set();
  for (const item of elements) {
    if (item.type !== "relation") continue;
    const shores = item.members.filter(
      (m) => m.type === "way" && ["", "outer", "inner"].includes(m.role),
    );
    const outline = rings(
      shores.filter((m) => m.role !== "inner").map((m) => m.geometry),
    );
    if (!outline.length) continue;
    lakes.push([
      ...outline,
      ...rings(shores.filter((m) => m.role === "inner").map((m) => m.geometry)),
    ]);
    shores.forEach((m) => members.add(m.ref));
  }
  for (const way of elements) {
    const tags = way.tags || {};
    if (tags.waterway === "waterfall" || tags.natural === "waterfall") {
      const p =
        way.type === "node"
          ? way
          : way.geometry?.[Math.floor(way.geometry.length / 2)];
      if (p) {
        const [x, z] = project(p);
        if (Math.max(Math.abs(x), Math.abs(z)) < 4.96)
          falls.push({ x, z, name: tags.name || "Waterfall" });
      }
      continue;
    }
    if (way.type !== "way" || !way.geometry?.length) continue;
    if (tags.natural === "water" || tags.waterway === "riverbank") {
      if (!members.has(way.id) && rings([way.geometry]).length)
        lakes.push([way.geometry]);
    } else if (["river", "stream"].includes(tags.waterway))
      streams.push(way.geometry);
    else if (king.has(way.id) || /kungsleden/i.test(tags.name || ""))
      trails.set(way.id, way.geometry);
    else if (
      [
        "footway",
        "path",
        "bridleway",
        "steps",
        "cycleway",
        "pedestrian",
      ].includes(tags.highway)
    )
      paths.push(way.geometry);
    else if (tags.highway) roads.push(way.geometry);
  }
  return { lakes, streams, roads, paths, falls, trails: [...trails.values()] };
}

export function mapURL(bbox = "(68.088,18.285,68.185,18.544)") {
  const query = `[out:json][timeout:20];
    rel[route~"^(hiking|foot)$"][name~"Kungsleden",i]${bbox}->.routes;
    way(r.routes)${bbox}->.king;
    .king out ids;
    (.king;
     way[highway~"^(primary|secondary|tertiary|unclassified|residential|service|road|track|footway|path|bridleway|steps|cycleway|pedestrian)$"]${bbox};
     node[waterway=waterfall]${bbox};way[waterway=waterfall]${bbox};
     node[natural=waterfall]${bbox};way[natural=waterfall]${bbox};
     way[natural=water]${bbox};
     way[waterway~"^(river|stream|riverbank)$"]${bbox};
     rel[type=multipolygon][natural=water]${bbox};);
    out geom;`;
  return (
    "https://overpass-api.de/api/interpreter?data=" + encodeURIComponent(query)
  );
}
export async function fetchMap(regional = false) {
  const local =
    typeof window === "undefined"
      ? {}
      : import.meta.glob("./scans/*.json", {
          eager: true,
          import: "default",
        });
  const file = regional ? "./scans/corridor.json" : "./scans/map.json";
  if (local[file]) return local[file];
  const response = await fetch(mapURL(regional ? corridorBounds : undefined), {
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) throw Error(response.status);
  const result = await response.json();
  if (result.remark) throw Error(result.remark);
  return features(result.elements);
}

export function masks(
  { lakes, streams, trails, roads, paths, falls },
  cx = 0,
  cz = 0,
) {
  const size = cx || cz ? 1024 : 2048;
  function layer() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d");
    ctx.translate(size / 2, size / 2);
    ctx.scale(size / 10, size / 10);
    ctx.translate(-cx, -cz);
    ctx.fillStyle = ctx.strokeStyle = "white";
    ctx.lineJoin = ctx.lineCap = "round";
    return ctx;
  }
  function trace(ctx, way) {
    ctx.moveTo(...project(way[0]));
    for (let i = 1; i < way.length; i++) ctx.lineTo(...project(way[i]));
  }
  const basin = layer();
  let mainLake = false;
  const water = layer(),
    route = layer();
  for (const lake of lakes) {
    const primary =
      !cx &&
      !cz &&
      contains(
        lake.map((ring) => ring.map(project)),
        0.55,
        -1.13,
      );
    if (primary) mainLake = true;
    const ctx = primary ? basin : water;
    ctx.beginPath();
    for (const ring of lake) trace(ctx, ring);
    ctx.fill("evenodd");
  }
  for (const [ctx, ways, width] of [
    [water, streams, 0.006],
    [route, trails, 0.022],
  ]) {
    ctx.lineWidth = width;
    ctx.beginPath();
    for (const way of ways) trace(ctx, way);
    ctx.stroke();
  }
  const network = layer();
  function line(ways, width, color, dash = []) {
    network.strokeStyle = color;
    network.setLineDash(dash);
    network.lineWidth = width;
    network.beginPath();
    for (const way of ways) trace(network, way);
    network.stroke();
  }
  line(roads, 0.047, "#534437");
  line(roads, 0.031, "#ede0c1");
  line(paths, 0.008, "#513a26");
  line(paths, 0.006, "#fff1c8", [0.047, 0.024]);
  const mask = mainLake ? basin.getImageData(0, 0, size, size).data : null;
  const pixels = water.getImageData(0, 0, size, size).data;
  const index = (v) =>
    Math.max(0, Math.min(size - 1, Math.floor(((v + 5) * size) / 10)));
  const basinWet = (x, z) =>
    !!mask && mask[4 * (index(z - cz) * size + index(x - cx)) + 3] > 127;
  return {
    basin: mainLake ? basin.canvas : null,
    basinWet,
    water: lakes.length || streams.length ? water.canvas : null,
    route: trails.length ? route.canvas : null,
    network: roads.length || paths.length ? network.canvas : null,
    hasRoads: !!roads.length,
    hasPaths: !!paths.length,
    falls,
    wet: (x, z) =>
      basinWet(x, z) ||
      pixels[4 * (index(z - cz) * size + index(x - cx)) + 3] > 0,
  };
}

export const corridorBounds = "(67.905,18.045,68.185,18.544)";
