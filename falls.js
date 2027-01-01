import * as T from "three";

export const example = { x: 0.89, z: -0.58, name: "Illustrative cascade" };
// A stepped channel in the illustration only. Never alter measured terrain.
export function channel(x, z, base) {
  const edge = Math.abs(z - example.z + 0.008 * Math.sin(30 * x));
  const blend = T.MathUtils.smoothstep(edge, 0.022, 0.069);
  const ends =
    1 -
    T.MathUtils.smoothstep(x, 0.73, 0.77) +
    T.MathUtils.smoothstep(x, 1, 1.08);
  const bed =
    0.014 * (x - 0.77) +
    0.035 * T.MathUtils.smoothstep(x, 0.8, 0.83) +
    0.066 * T.MathUtils.smoothstep(x, 0.88, 0.907);
  return T.MathUtils.lerp(bed, base, Math.max(blend, ends));
}

// PlaneGeometry splits each cell along its bottom-left to top-right diagonal.
export function meshHeight(geometry) {
  const { widthSegments: n } = geometry.parameters;
  const p = geometry.attributes.position;
  return (x, z) => {
    const u = T.MathUtils.clamp(((x + 5) * n) / 10, 0, n),
      v = T.MathUtils.clamp(((z + 5) * n) / 10, 0, n);
    const i = Math.min(n - 1, Math.floor(u)),
      j = Math.min(n - 1, Math.floor(v));
    const a = u - i,
      b = v - j,
      k = i + j * (n + 1);
    const tr = p.getY(k + 1),
      bl = p.getY(k + n + 1);
    return a + b <= 1
      ? p.getY(k) * (1 - a - b) + tr * a + bl * b
      : p.getY(k + n + 2) * (a + b - 1) + tr * (1 - b) + bl * (1 - a);
  };
}

export function cascade(group, location, height, ice) {
  const { x, z } = location,
    demo = location === example;
  const gradient = new T.Vector2(
    height(x + 0.03, z) - height(x - 0.03, z),
    height(x, z + 0.03) - height(x, z - 0.03),
  );
  if (demo || gradient.length() < 1e-6) gradient.set(1, 0);
  gradient.normalize();
  const run = demo ? 0.25 : 0.072,
    width = demo ? 0.039 : 0.018;
  function point(t, side) {
    const d = (0.5 - t) * run;
    const bend = demo ? -0.008 * Math.sin(30 * (x + d)) : 0;
    const a = x + d * gradient.x - side * gradient.y;
    const b = z + d * gradient.y + side * gradient.x + bend;
    return new T.Vector3(a, Math.max(demo ? 0 : -1, height(a, b)) + 0.004, b);
  }
  if (demo) {
    const rock = new T.InstancedMesh(
      new T.IcosahedronGeometry(1, 1),
      new T.MeshStandardMaterial({ roughness: 0.88 }),
      96,
    );
    const pose = new T.Object3D();
    for (let i = 0; i < 96; i++) {
      const side = i % 2 ? 1 : -1;
      const t = i / 96,
        r = 0.005 + 0.013 * (0.5 + 0.5 * Math.sin(i * 53));
      pose.position.copy(point(t, side * (width * 0.52 + r * 0.82)));
      pose.scale.set(r * 1.35, r * 0.95, r);
      pose.rotation.set(i * 0.3, i * 0.7, i);
      pose.updateMatrix();
      rock.setMatrixAt(i, pose.matrix);
      rock.setColorAt(
        i,
        new T.Color(ice ? "#e4edf1" : i % 3 ? "#685f51" : "#938371"),
      );
    }
    rock.castShadow = rock.receiveShadow = true;
    group.add(rock);
  }
  const geo = new T.PlaneGeometry(1, 1, 10, 60);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const t = Math.floor(i / 11) / 60;
    const side = ((i % 11) / 10 - 0.5) * width * (1 + 0.12 * Math.sin(t * 37));
    const p = point(t, side);
    pos.setXYZ(i, p.x, p.y + 0.0015 * Math.sin(i * 8), p.z);
  }
  geo.computeVertexNormals();
  const material = new T.MeshStandardMaterial({
    color: ice ? 0xcde6ef : 0x79c6cc,
    side: T.DoubleSide,
    roughness: 0.36,
  });
  const stream = new T.Mesh(geo, material);
  group.add(stream);
  const particles = new T.BufferGeometry();
  const drops = new T.Float32BufferAttribute(new Float32Array(360 * 3), 3);
  particles.setAttribute("position", drops);
  const spray = new T.Points(
    particles,
    new T.PointsMaterial({
      color: 0xffffff,
      size: demo ? 0.004 : 0.002,
      opacity: 0.83,
      transparent: true,
      depthWrite: false,
    }),
  );
  spray.frustumCulled = false;
  spray.visible = !ice;
  group.add(spray);
  // Reuse the sampled channel instead of querying the terrain for each droplet.
  const rows = Array.from({ length: 11 }, (_, i) =>
    Array.from({ length: 61 }, (_, j) =>
      new T.Vector3().fromBufferAttribute(pos, j * 11 + i),
    ),
  );
  const p = new T.Vector3();
  return {
    target: point(0.5, 0),
    direction: gradient,
    update(time) {
      if (ice) return;
      for (let i = 0; i < drops.count; i++) {
        const row = rows[i % 11];
        const t =
          ((i * 0.618034 + time * (0.42 + 0.18 * Math.sin(i))) % 1) * 60;
        const j = Math.floor(t);
        p.lerpVectors(row[j], row[j + 1], t - j);
        drops.setXYZ(
          i,
          p.x,
          p.y + 0.001 + 0.009 * Math.max(0, Math.sin(i + t)) ** 4,
          p.z,
        );
      }
      drops.needsUpdate = true;
    },
  };
}
