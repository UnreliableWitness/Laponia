import * as T from "three";
import { meshHeight } from "./falls.js";

// The whole corridor uses these world units. The lake is a mesh in that same scene.
export const scale = 48;
export function createCozy(
  Water,
  { renderer, scene, camera, land, water, inside },
) {
  const level = water.position.y;
  const sample = meshHeight(land.geometry);
  const bank = land.material.clone();
  const original = land.material;
  const engine = new Water({
    renderer,
    scene,
    camera,
    preset: "lake",
    quality: "medium",
    level: level * scale,
    bounds: { size: 10 * scale },
    shore: {
      source: {
        heightmap: (x, z) => {
          const u = x / scale,
            v = z / scale;
          const h = sample(u, v);
          return (
            scale *
            (inside(u, v)
              ? Math.min(level - 0.01, h)
              : Math.max(level + 0.006, h))
          );
        },
      },
      waveBands: { period: 3.4, reach: 7 },
      variation: 1,
      setPeriod: 24,
      swash: { height: 0.65, lace: true },
      foam: { waterline: 1, rings: 0.65, streaks: 1 },
      ramp: {
        sheet: "#ade5de",
        shallow: "#42b8b2",
        deep: "#15465c",
        shelf: 1.75,
      },
    },
  });
  let disposed = false,
    interactive = false,
    previous,
    ready = false;
  engine.mesh.visible = false;
  function visible(active) {
    engine.mesh.visible = active;
    water.visible = !active;
    land.material = active ? bank : original;
  }
  return {
    ready: Promise.resolve(engine.ready).then(() => {
      if (disposed) return;
      engine.applySwash(bank);
      interactive = engine.enableInteractive?.({
        size: 48,
        follow: () => camera.position,
      });
      ready = true;
    }),
    update(dt, active, calm) {
      visible(active && ready);
      if (!active || !ready) return false;
      if (calm !== previous) {
        engine.setPreset({ calm });
        previous = calm;
      }
      engine.update(dt);
      return true;
    },
    splash(p) {
      if (interactive) engine.splash(p, 0.12, 0.45);
    },
    resize() {
      return engine.setQuality("medium");
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      visible(false);
      engine.dispose();
      bank.dispose();
    },
  };
}
