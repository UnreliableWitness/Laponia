import { boards, granite as rockSurface } from "./surfaces.js";
import * as T from "three";
import { breeze } from "./water.js";
export { breeze, lake } from "./water.js";
// Batch repeated shapes by material so details do not each cost a draw call.
function batch(
  group,
  geometry,
  count,
  material = new T.MeshStandardMaterial({ flatShading: true }),
) {
  const mesh = new T.InstancedMesh(geometry, material, count);
  mesh.count = 0;
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  const pose = new T.Object3D();
  return (x, y, z, w, h, d, color, rx = 0, ry = 0, rz = 0) => {
    pose.position.set(x, y, z);
    pose.rotation.set(rx, ry, rz);
    pose.scale.set(w, h, d);
    pose.updateMatrix();
    mesh.setMatrixAt(mesh.count, pose.matrix);
    mesh.setColorAt(mesh.count++, new T.Color(color));
  };
}

// Leaf sprays share a soft outward normal while individual leaves break the silhouette.
function spray(count) {
  const positions = [],
    normals = [],
    colors = [];
  const golden = 2.399963;
  for (let i = 0; i < count; i++) {
    const h = 1 - (2 * (i + 0.5)) / count,
      a = golden * i,
      r = Math.sqrt(1 - h * h);
    const facing = new T.Vector3(r * Math.cos(a), h, r * Math.sin(a));
    const center = facing
      .clone()
      .multiplyScalar(0.48 + 0.38 * Math.abs(Math.sin(i * 37)));
    const across = new T.Vector3(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(
      0.28 + 0.14 * Math.cos(i),
    );
    const up = new T.Vector3()
      .crossVectors(facing, across)
      .normalize()
      .multiplyScalar(0.46);
    const color = 0.73 + 0.21 * h + 0.15 * Math.sin(i * 15);
    for (const [u, v] of [
      [-1, 0],
      [0, -1],
      [1, 0],
      [-1, 0],
      [1, 0],
      [0, 1],
    ]) {
      const point = center
        .clone()
        .addScaledVector(across, u)
        .addScaledVector(up, v);
      positions.push(...point.toArray());
      normals.push(...point.normalize().toArray());
      colors.push(color * 1.03, color, color * 0.82);
    }
  }
  const g = new T.BufferGeometry();
  for (const [key, values] of Object.entries({
    position: positions,
    normal: normals,
    color: colors,
  }))
    g.setAttribute(key, new T.Float32BufferAttribute(values, 3));
  return g;
}
export function woodland(group, trees, grass, forest, season, random) {
  const bark = batch(
    group,
    new T.CylinderGeometry(0.55, 1, 1, 5),
    trees.length,
  );
  const leaves = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.92,
  });
  leaves.onBeforeCompile = (shader) => {
    shader.uniforms.breeze = breeze;
    shader.vertexShader =
      "uniform float breeze;\n" +
      "\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      vec3 root=instanceMatrix[3].xyz;
      transformed.x+=.085*(1.+position.y)*sin(root.x*3.+root.z*2.+breeze*1.7);
    `,
      );
  };
  const crown = batch(group, spray(24), trees.length * 3, leaves);
  const close = trees.filter(([x, , z]) => Math.hypot(x, z) < 1.55);
  const tuft = batch(group, spray(16), close.length * 14, leaves);
  const branch = batch(
    group,
    new T.CylinderGeometry(0.42, 1, 1, 5),
    close.length * 2,
  );
  for (const [x, y, z] of trees) {
    const r = 0.0012 + random() * 0.0024;
    const a = random() * 6.28;
    bark(x, y + r * 0.6, z, r * 0.16, r * 1.8, r * 0.16, "#c7bca0", 0, 0, 0.14);
    const tone = forest
      .clone()
      .lerp(grass, random() * 0.64)
      .multiplyScalar(0.49 + random() * 0.43);
    if (Math.hypot(x, z) < 1.55) {
      for (const side of [-1, 1])
        branch(
          x + side * r * 0.28,
          y + r,
          z,
          r * 0.085,
          r * 0.94,
          r * 0.085,
          "#ac967c",
          0,
          0,
          -side * 0.64,
        );
      for (let j = 0; j < 14; j++) {
        const angle = j * 2.4 + a;
        const rise = j / 14;
        const width = (1.03 - 0.48 * rise) * r;
        const size = r * (0.26 + 0.2 * random());
        const highlight = tone
          .clone()
          .lerp(
            season === 3 ? new T.Color("#ffffff") : grass,
            0.18 + rise * 0.44,
          );
        tuft(
          x + width * Math.cos(angle),
          y + r * (1.12 + rise * 1.52),
          z + width * Math.sin(angle),
          size,
          size * 1.21,
          size,
          highlight,
          angle,
          a,
        );
      }
    }
    for (let i = 0; i < 3; i++) {
      const side = i - 1;
      const size = r * (side ? 0.66 : 0.83);
      const tint = tone.clone().multiplyScalar(side ? 0.83 : 1.16);
      if (season === 3 && !side) tint.lerp(new T.Color("#f5fcff"), 0.8);
      crown(
        x + side * r * 0.54 * Math.cos(a),
        y + r * (side ? 1.32 : 1.95),
        z + side * r * 0.54 * Math.sin(a),
        size,
        size * (1 + random() * 0.45),
        size,
        tint,
        side * 0.26,
        a,
      );
    }
  }
}

export function shore(group, height, wet, season, random, site = 0) {
  const granite = new T.IcosahedronGeometry(1, 2);
  const pos = granite.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    const scale =
      0.96 +
      0.11 * Math.sin(7 * x + 3 * y) * Math.cos(6 * z - 2 * y) +
      0.06 * Math.sin(19 * y + 12 * z);
    pos.setXYZ(i, x * scale, Math.min(0.78, y * scale), z * scale);
  }
  granite.computeVertexNormals();
  const stone = batch(
    group,
    granite,
    3000,
    new T.MeshStandardMaterial({ ...rockSurface, roughness: 0.99 }),
  );
  const pebble = batch(group, new T.IcosahedronGeometry(1, 0), 8500);
  const blade = batch(group, new T.ConeGeometry(1, 1, 3), 28000);
  for (let i = 0; i < 4000; i++) {
    const x = random() * 1.7 - 0.85,
      z = random() * 1.32 - 0.64;
    const y = height(x, z);
    if (wet(x, z)) continue;
    if (random() < [0.24, 0.68, 0.12][site]) {
      for (let j = 0; j < 2; j++) {
        const r = 0.00055 + 0.0035 * random() ** 3;
        pebble(
          x,
          y,
          z,
          r,
          0.61 * r,
          0.76 * r,
          season === 3 ? "#dfe5e6" : random() < 0.5 ? "#837466" : "#b8a483",
          random(),
          random() * 6,
        );
      }
    } else if (season !== 3 && Math.abs(x) > 0.045) {
      const size = 0.0007 + random() * 0.0022;
      for (let j = -3; j <= 3; j++)
        blade(
          x + 0.001 * j,
          y + size * 0.29,
          z + 0.003 * random(),
          0.00024,
          size * (0.58 + random() * 0.55),
          0.00019,
          season === 2 ? "#b17633" : random() < 0.5 ? "#8f933e" : "#626d34",
          0.24,
          random() * 0.7,
          j * 0.26,
        );
    }
  }
  const rush = batch(group, new T.ConeGeometry(1, 1, 4), 9000);
  for (let i = 0; i < 3000; i++) {
    const x = (random() - 0.5) * (i < 1400 ? 0.98 : 9.9),
      z = (random() - 0.5) * (i < 1400 ? 0.98 : 9.9);
    const y = height(x, z);
    if (wet(x, z)) continue;
    if (y < 0.055 || y > 0.85 || random() < 0.075) {
      const r = 0.001 + random() ** 3 * [0.018, 0.004, 0.004][site];
      stone(
        x,
        y,
        z,
        r,
        r * 0.29,
        r * 0.8,
        season === 3 ? "#dce4e6" : random() < 0.5 ? "#827769" : "#a09880",
        0.18,
        random() * 6,
      );
    } else if (y < 0.54 && season !== 3) {
      for (let j = -1; j <= 1; j++) {
        rush(
          x + j * 0.006,
          y + 0.001,
          z,
          0.001,
          0.002 + random() * 0.003,
          0.001,
          season === 2 ? "#de903a" : random() < 0.5 ? "#afae4e" : "#788141",
          0.2,
          0,
          -j * 0.41,
        );
      }
    }
  }
}

export function cabins(group, height, winter, layout, site = 0, index = 0) {
  const timber = batch(
    group,
    new T.BoxGeometry(),
    900,
    new T.MeshStandardMaterial(boards),
  );
  const glow = batch(group, new T.BoxGeometry(), 40, new T.MeshBasicMaterial());
  let mainFloor;
  for (const [x, z, k] of layout ?? [
    [0, 0, 1],
    [-0.29, 0.135, 0.69],
    [-0.21, -0.19, 0.65],
  ]) {
    const samples = [height(x, z)];
    for (const i of [-1, 0, 1])
      for (const j of [-1, 0, 1])
        samples.push(height(x + i * 0.13 * k, z + j * 0.09 * k));
    const y = Math.max(...samples);
    const depth = (y - Math.min(...samples)) / k + 0.06;
    if (!x) mainFloor = y;
    function part(a, b, c, w, h, d, color, angle = 0, draw = timber) {
      draw(x + a * k, y + b * k, z + c * k, w * k, h * k, d * k, color, angle);
    }
    // STF exterior photos inform the finishes. Dimensions are interpreted
    // within the mapped footprint, not surveyed elevations.
    const shutters = site === 2,
      annex = site === 1 && index === 1;
    const trim = shutters || annex ? "#ede8d8" : "#9d3831";
    const wood = annex ? "#996442" : ["#503b30", "#463632", "#42342e"][site];
    const iron = "#393b3b",
      roof = shutters ? "#444749" : "#747878";
    const pane = winter ? "#f6b967" : "#374846";
    part(0, 0.012, 0, 0.244, 0.017, 0.155, "#372d25");
    for (const end of [-1, 1])
      for (let post = -3; post <= 3; post++)
        part(
          post * 0.037,
          0.012 - depth / 2,
          end * 0.069,
          0.011,
          depth,
          0.016,
          "#625d55",
        );
    part(0, 0.076, 0, 0.25, 0.114, 0.165, wood);
    for (let i = -34; i <= 34; i++)
      part(
        i * 0.0036,
        0.076,
        0,
        0.00085,
        0.114,
        0.167,
        i % 4 ? "#332823" : "#655246",
      );
    for (let j = 0; j < 12; j++)
      part(0, 0.134 + j * 0.0035, 0, 0.25, 0.004, 0.165 - j * 0.0137, wood);
    for (const s of [-1, 1]) {
      const angle = s * 0.42;
      part(0, 0.154, s * 0.047, 0.265, 0.006, 0.105, roof, angle);
      for (let j = -19; j <= 19; j++)
        part(
          j * 0.0068,
          0.158,
          s * 0.047,
          0.0009,
          0.002,
          0.105,
          "#575a57",
          angle,
        );
      if (winter)
        part(0, 0.162, s * 0.047, 0.267, 0.009, 0.106, "#f2f5f2", angle);
      part(0, 0.132, s * 0.094, 0.266, 0.009, 0.004, iron);
      for (const end of [-1, 1]) {
        part(
          end * 0.132,
          0.153,
          s * 0.047,
          0.003,
          0.01,
          0.106,
          "#94897b",
          angle,
        );
        part(end * 0.124, 0.077, s * 0.082, 0.004, 0.115, 0.005, "#372b26");
      }
      // Gable window and narrow timber reveal.
      part(s * 0.126, 0.084, 0, 0.004, 0.053, 0.025, trim);
      part(s * 0.129, 0.084, 0, 0.002, 0.047, 0.021, pane, 0, glow);
      const positions = annex
        ? [-0.078, 0.078]
        : shutters
          ? [-0.092, -0.064, 0.066, 0.094]
          : [-0.09, -0.048, 0.052, 0.095];
      const width = shutters ? 0.022 : 0.027;
      for (const a of positions) {
        part(a, 0.084, s * 0.085, width, 0.054, 0.004, trim);
        part(a, 0.084, s * 0.088, width - 0.004, 0.047, 0.002, pane, 0, glow);
        part(a, 0.093, s * 0.09, width, 0.002, 0.001, trim);
        part(a, 0.056, s * 0.089, width + 0.003, 0.002, 0.008, "#948777");
        if (shutters)
          part(
            a + (Math.abs(a) > 0.08 ? 1 : -1) * Math.sign(a) * 0.019,
            0.084,
            s * 0.086,
            0.012,
            0.054,
            0.003,
            "#dedacd",
          );
      }
    }
    part(0, 0.177, 0, 0.266, 0.004, 0.009, iron);
    for (const a of annex ? [-0.069] : [-0.069, -0.055, 0.084]) {
      part(a, 0.195, -0.036, 0.005, 0.079, 0.006, iron);
      part(a, 0.236, -0.036, 0.009, 0.003, 0.011, iron);
    }
    part(0, 0.062, 0.086, 0.029, 0.091, 0.005, trim);
    part(0, 0.062, 0.09, 0.024, 0.086, 0.004, shutters ? "#e6e1d5" : "#845c43");
    part(0, 0.084, 0.093, 0.014, 0.025, 0.002, pane, 0, glow);
    part(0.009, 0.058, 0.094, 0.003, 0.003, 0.003, "#ccb596");
    if (site === 0) {
      part(0, 0.121, 0.102, 0.069, 0.005, 0.042, roof, 0.15);
      for (const a of [-0.03, 0.03])
        part(a, 0.068, 0.119, 0.003, 0.1, 0.004, wood);
    }
    const plank = "#a39076";
    // Ground the porch even where the DEM falls away from the door.
    const landing = (height(x, z + 0.155 * k) - y) / k;
    const rise = Math.max(0.004, (0.02 - landing) / 5);
    for (let j = 0; j < 5; j++) {
      const c = 0.098 + j * 0.0125,
        top = 0.02 - j * rise;
      const bottom = Math.min(
        top - rise,
        (height(x, z + c * k) - y) / k - 0.004,
      );
      part(0, (top + bottom) / 2, c, 0.055, top - bottom, 0.0125, "#756453");
      part(0, top, c, 0.058, 0.002, 0.013, plank);
    }
    if (site === 0) {
      // Three boards independently follow the slope out from the steps.
      for (let j = 0; j < 14; j++) {
        const c = 0.172 + j * 0.035;
        const h = height(x, z + c * k);
        const pitch = Math.atan2(
          height(x, z + (c - 0.0175) * k) - height(x, z + (c + 0.0175) * k),
          0.035 * k,
        );
        for (let l = -1; l <= 1; l++)
          part(
            l * 0.004,
            (h - y) / k + 0.004,
            c,
            0.0037,
            0.002,
            0.035,
            plank,
            pitch,
          );
      }
    } else {
      const a = -0.074,
        c = 0.132,
        b = (height(x + a * k, z + c * k) - y) / k;
      part(a, b + 0.03, c, 0.047, 0.003, 0.013, plank);
      for (const s of [-1, 1]) {
        part(a, b + 0.017, c + s * 0.015, 0.048, 0.003, 0.006, plank);
        for (const e of [-1, 1])
          part(
            a + e * 0.017,
            b + 0.014,
            c + s * 0.006,
            0.003,
            0.033,
            0.003,
            plank,
            s * 0.48,
          );
      }
    }
  }
  return mainFloor;
}

// Soft billboards share one radial falloff texture.
export function hearth(scene) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d");
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "white");
  grad.addColorStop(0.4, "rgba(255,255,255,.37)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const map = new T.CanvasTexture(c);
  function sprite(color, opacity) {
    const puff = new T.Sprite(
      new T.SpriteMaterial({
        map,
        color,
        transparent: true,
        opacity,
        depthWrite: false,
      }),
    );
    scene.add(puff);
    return puff;
  }
  const smoke = Array.from({ length: 14 }, () => sprite("#fff2dc", 0.2));
  const halos = [sprite("#ff9f3f", 0.045), sprite("#ff9f3f", 0.045)];
  return (time, ground, wind) => {
    smoke.forEach((p, i) => {
      const f = (time * 0.24 + i / smoke.length) % 1;
      p.position.set(
        -0.069 +
          f * f * (0.12 + wind * 0.26) +
          0.018 * Math.sin(f * 9 + time) * f,
        ground + 0.236 + 0.37 * f,
        -0.036,
      );
      p.scale.setScalar(0.038 + 0.19 * f);
      p.material.opacity = 0.32 * (1 - f);
    });
    halos.forEach((h, i) => {
      h.position.set(i ? 0.075 : -0.075, ground + 0.082, 0.098);
      h.scale.setScalar(0.14);
      h.material.blending = T.AdditiveBlending;
    });
  };
}
