import * as T from "three";
const coarse = 80;
// Fine boundaries follow the coarse edge exactly, even across mixed detail levels.
export function panelGeometry(tile, n, season = 1) {
  const g = new T.PlaneGeometry(10, 10, n, n).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  const colors = new Float32Array(p.count * 3);
  const low = new T.Color("#819263"),
    alpine = new T.Color("#b1a17b"),
    rock = new T.Color("#716d67"),
    snow = new T.Color("#f6fbfb");
  const autumn = new T.Color("#b66c29");
  const tint = new T.Color();
  const h = tile.height;
  function border(i, sample) {
    const step = n / coarse;
    const a = Math.floor(i / step) * step;
    return T.MathUtils.lerp(
      sample(a),
      sample(Math.min(n, a + step)),
      (i - a) / step,
    );
  }
  for (let k = 0; k < p.count; k++) {
    const i = k % (n + 1),
      j = Math.floor(k / (n + 1));
    const x = tile.x - 5 + (10 * i) / n,
      z = tile.z - 5 + (10 * j) / n;
    let y = h(x, z);
    if (i === 0 || i === n)
      y = border(j, (v) => h(x, tile.z - 5 + (10 * v) / n));
    else if (j === 0 || j === n)
      y = border(i, (v) => h(tile.x - 5 + (10 * v) / n, z));
    p.setY(k, y);
    const slope =
      Math.hypot(
        y - h(x + (i === n ? -0.03 : 0.03), z),
        y - h(x, z + (j === n ? -0.03 : 0.03)),
      ) / 0.03;
    tint
      .copy(low)
      .lerp(alpine, T.MathUtils.smoothstep(y, 0.07, 0.45))
      .lerp(rock, T.MathUtils.smoothstep(y + 0.42 * slope, 0.35, 0.8))
      .lerp(snow, T.MathUtils.smoothstep(y - 0.22 * slope, 0.75, 1.05));
    if (season === 3) tint.lerp(snow, 0.85);
    if (season === 0)
      tint.lerp(snow, 0.82 * T.MathUtils.smoothstep(y, 0.16, 0.5));
    if (season === 2)
      tint.lerp(autumn, 0.65 * (1 - T.MathUtils.smoothstep(y, 0.12, 0.55)));
    tint.toArray(colors, k * 3);
    g.attributes.uv.setXY(k, (x + 15) / 20, (25 - z) / 30);
  }
  g.setAttribute("color", new T.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}
