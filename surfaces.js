import * as T from "three";

// Periodic noise avoids seams across repeated terrain and board UVs.
function lattice(x, y, size) {
  let h = Math.imul(x % size, 374761393) + Math.imul(y % size, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(u, v, size) {
  const x = Math.floor(u * size),
    y = Math.floor(v * size);
  const a = T.MathUtils.smoothstep(u * size - x, 0, 1);
  const b = T.MathUtils.smoothstep(v * size - y, 0, 1);
  const row = (j) =>
    T.MathUtils.lerp(lattice(x, j, size), lattice(x + 1, j, size), a);
  return T.MathUtils.lerp(row(y), row(y + 1), b);
}

function surface(size, repeat, sample) {
  const values = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const value = sample((i % size) / size, Math.floor(i / size) / size);
    values.fill(T.MathUtils.clamp(value, 0, 255), 4 * i, 4 * i + 3);
    values[4 * i + 3] = 255;
  }
  const map = new T.DataTexture(values, size, size);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.setScalar(repeat);
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}
const ground = surface(512, 12, (u, v) => {
  const ridge = Math.abs(noise(u, v, 38) - 0.5);
  return (
    120 +
    52 * noise(u, v, 9) +
    70 * ridge +
    48 * noise(u, v, 126) +
    65 * noise(u, v, 512)
  );
});
const timber = surface(256, 1, (u, v) => {
  const warp = noise(u, v, 5) * 0.032;
  return (
    198 +
    18 * Math.sin(2 * Math.PI * 62 * (u + warp)) +
    42 * noise(u, v / 12, 152)
  );
});
export const soil = {
  map: ground,
  bumpMap: ground,
  bumpScale: 0.8,
  roughness: 0.96,
};
export const boards = {
  map: timber,
  bumpMap: timber,
  bumpScale: 0.42,
  roughness: 0.8,
};

// Scanned normal and roughness maps retain the seasonal paint and lichen colors.
export const granite = { ...soil };
const scans =
  typeof window === "undefined"
    ? {}
    : import.meta.glob("./scans/*.jpg", {
        eager: true,
        query: "?inline",
        import: "default",
      });
export function applyScans() {
  const loader = new T.TextureLoader();
  let count = 0;
  for (const [name, material, repeat] of [
    ["mossy_rock", granite, 1],
    ["weathered_planks", boards, 1],
    ["mossy_rock", soil, 34],
  ]) {
    const normal = scans["./scans/" + name + "_nor_gl.jpg"];
    const rough = scans["./scans/" + name + "_rough.jpg"];
    if (!normal || !rough) continue;
    for (const [key, url] of [
      ["normalMap", normal],
      ["roughnessMap", rough],
    ]) {
      const texture = loader.load(url);
      texture.wrapS = texture.wrapT = T.RepeatWrapping;
      texture.repeat.setScalar(repeat);
      texture.anisotropy = 4;
      material[key] = texture;
    }
    material.normalScale = new T.Vector2(0.68, 0.68);
    delete material.bumpMap;
    count++;
  }
  return count;
}
