import * as T from "three";
import { panelGeometry } from "./atlas.js";
import { stops, layouts, covers, footprints } from "./region.js";
import { basinLevel } from "./limnology.js";
import { soil } from "./surfaces.js";
import { shore, woodland, cabins, hearth, lake } from "./details.js";
import { meshHeight } from "./falls.js";
import { scale } from "./cozy.js";

const buildingsData =
  import.meta.glob("./scans/buildings.json", {
    eager: true,
    import: "default",
  })["./scans/buildings.json"] ?? [];
function seedRandom(seed) {
  return () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

function skirt(tile, geometry) {
  const edge = [];
  const p = geometry.attributes.position;
  const n = geometry.parameters.widthSegments;
  for (let i = 0; i < n; i++) {
    const sides = [];
    if (tile.z === 0) sides.push([i, i + 1]);
    if (tile.z === 20) sides.push([n * (n + 1) + i, n * (n + 1) + i + 1]);
    if (tile.x === -10) sides.push([i * (n + 1), (i + 1) * (n + 1)]);
    if (tile.x === 0) sides.push([i * (n + 1) + n, (i + 1) * (n + 1) + n]);
    for (const [a, b] of sides) {
      const x = p.getX(a),
        z = p.getZ(a),
        u = p.getX(b),
        v = p.getZ(b);
      const l = [x, p.getY(a), z],
        r = [u, p.getY(b), v];
      edge.push(...l, ...r, x, -0.56, z, ...r, u, -0.56, v, x, -0.56, z);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(edge, 3));
  g.computeVertexNormals();
  return new T.Mesh(
    g,
    new T.MeshStandardMaterial({ color: "#766450", side: T.DoubleSide }),
  );
}

function layer(parent, geometry, canvas, color, order) {
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  const Material = order === 1 ? T.MeshStandardMaterial : T.MeshBasicMaterial;
  const m = new T.Mesh(
    geometry,
    new Material({
      map: texture,
      color,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -order,
      polygonOffsetUnits: -order,
    }),
  );
  m.renderOrder = order;
  parent.add(m);
  return m;
}

export function landscape(tiles, season, horizon = []) {
  const root = new T.Group();
  root.scale.setScalar(scale);
  const routes = [],
    paths = [],
    sites = [];
  const distant = new T.Group();
  root.add(distant);
  const mountain = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
  });
  for (const tile of horizon) {
    const mesh = new T.Mesh(panelGeometry(tile, 80, season), mountain);
    mesh.position.set(tile.x, 0, tile.z);
    distant.add(mesh);
  }
  const north = tiles.find((t) => t.x === 0 && t.z === 0);
  const level = north?.map?.basin
    ? basinLevel(north.height, north.map.basinWet)
    : undefined;
  let water, land;
  for (const tile of tiles) {
    const { x, z, map } = tile;
    const group = new T.Group();
    group.position.set(x, 0, z);
    root.add(group);
    const geometry = panelGeometry(tile, 320, season);
    const { position: p, uv } = geometry.attributes;
    for (let i = 0; i < p.count; i++) {
      const a = p.getX(i),
        b = p.getZ(i);
      uv.setXY(i, 0.5 + a / 10, 0.5 - b / 10);
      if (tile === north && level !== undefined && map.basinWet(a, b))
        p.setY(i, level - 0.045);
    }
    geometry.computeVertexNormals();
    tile.sample = meshHeight(geometry);
    const terrain = new T.Mesh(
      geometry,
      new T.MeshStandardMaterial({ ...soil, vertexColors: true }),
    );
    terrain.receiveShadow = terrain.castShadow = true;
    group.add(terrain, skirt(tile, geometry));
    tile.terrain = terrain;
    if (!map) continue;
    if (map.water)
      lake(layer(group, geometry, map.water, "white", 1), season === 3);
    if (map.route) routes.push(layer(group, geometry, map.route, "#ff6832", 3));
    if (map.network)
      paths.push(layer(group, geometry, map.network, "white", 2));
    if (tile === north && level !== undefined) {
      land = terrain;
      water = layer(
        group,
        new T.PlaneGeometry(10, 10).rotateX(-Math.PI / 2),
        map.basin,
        "white",
        1,
      );
      water.position.y = level + 0.001;
      water.material.transparent = false;
      water.material.depthWrite = true;
      water.receiveShadow = true;
      lake(water, season === 3, () => -0.15);
    }
  }
  const find = (x, z) => tiles.find((tile) => covers(tile, x, z));
  function height(x, z) {
    const tile = find(x, z);
    return tile?.sample(x - tile.x, z - tile.z) ?? 0;
  }
  const wet = (x, z) => find(x, z)?.map?.wet(x, z) ?? false;
  for (const [i, stop] of stops.entries()) {
    const [x, z] = stop.position;
    if (!find(x, z)) {
      sites.push(null);
      continue;
    }
    const group = new T.Group();
    group.position.set(x, 0, z);
    root.add(group);
    const random = seedRandom(154 + i);
    const ground = (u, v) => height(x + u, z + v);
    const flooded = (u, v) => wet(x + u, z + v);
    const buildings = new T.Group();
    group.add(buildings);
    let models = footprints(stop, buildingsData);
    if (!models.length)
      models = layouts[i].map(([x, z, k]) => ({
        x: x * 0.1,
        z: z * 0.1,
        width: 0.022 * k,
        depth: 0.013 * k,
        angle: 0,
      }));
    const ambience = new T.Group();
    let floor;
    for (const [j, m] of models.entries()) {
      const house = new T.Group();
      house.position.set(m.x, 0, m.z);
      const angle = m.angle + (i === 1 ? 0 : Math.PI);
      house.rotation.y = -angle;
      const sx = m.width / 0.25,
        sz = m.depth / 0.165,
        sy = Math.min(0.027, Math.max(0.02, sz * 0.5));
      house.scale.set(sx, sy, sz);
      buildings.add(house);
      const sample = (a, b) =>
        ground(
          m.x + a * sx * Math.cos(angle) - b * sz * Math.sin(angle),
          m.z + a * sx * Math.sin(angle) + b * sz * Math.cos(angle),
        ) / sy;
      const base = cabins(house, sample, season === 3, [[0, 0, 1]], i, j);
      if (j === 0) {
        house.add(ambience);
        floor = base;
      }
    }
    const smoke = hearth(ambience);
    const plants = new T.Group();
    group.add(plants);
    const trees = [];
    for (let j = 0; j < 6500; j++) {
      const u = random() * 5 - 2.5,
        v = random() * 5 - 2.5;
      if (Math.hypot(u, v) < 0.12 || flooded(u, v)) continue;
      const y = ground(u, v);
      const patch = Math.sin(u * 6 + v * 2) + Math.cos(v * 9 - u * 3);
      if (y < 0.175 + 0.04 * patch && random() < 0.42) trees.push([u, y, v]);
    }
    woodland(
      plants,
      trees,
      new T.Color(season === 2 ? "#ecac47" : "#9fa952"),
      new T.Color(season === 2 ? "#a84520" : "#385739"),
      season,
      random,
    );
    const meadow = new T.Group();
    plants.add(meadow);
    const size = 0.16;
    meadow.scale.setScalar(size);
    shore(
      meadow,
      (u, v) => ground(u * size, v * size) / size,
      (u, v) =>
        flooded(u * size, v * size) ||
        models.some(
          (m) => Math.hypot(u * size - m.x, v * size - m.z) < m.width * 0.61,
        ),
      season,
      random,
      i,
    );
    sites.push({
      group,
      plants,
      ambience,
      buildings,
      run: (t, wind) => smoke(t, floor, wind),
      target: new T.Vector3(x, ground(0, 0) + 0.002, z),
    });
  }
  return {
    root,
    level,
    land,
    water,
    sites,
    height,
    wet,
    inside: north?.map?.basinWet,
    update(camera, target, distance, t, wind, showRoute, showPaths) {
      distant.visible = distance < 10;
      for (const site of sites) {
        if (!site) continue;
        const d = site.target.distanceTo(camera);
        site.plants.visible = d < 6;
        site.ambience.visible = d < 3;
        if (site.ambience.visible) site.run(t, wind);
      }
      for (const [list, on] of [
        [paths, showPaths],
        [routes, showRoute],
      ]) {
        for (const item of list) {
          item.visible = on;
          item.material.opacity =
            0.12 + 0.88 * T.MathUtils.smoothstep(distance, 0.4, 5);
        }
      }
    },
    dispose() {
      const resources = new Set();
      root.traverse((obj) => {
        if (obj.isInstancedMesh) obj.dispose();
        if (obj.geometry && !obj.isSprite) resources.add(obj.geometry);
        if (obj.material) resources.add(obj.material);
        if (obj.material?.map?.isCanvasTexture) resources.add(obj.material.map);
      });
      for (const item of resources) item.dispose();
    },
  };
}
