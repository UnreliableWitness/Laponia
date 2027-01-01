import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createCozy, scale } from "./cozy.js";

test("Cozy Water uses the corridor scene, camera and level and hands back the regional surface", async () => {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera();
  const land = new T.Mesh(
    new T.PlaneGeometry(10, 10, 10, 10).rotateX(-Math.PI / 2),
    new T.MeshStandardMaterial(),
  );
  const water = new T.Mesh();
  water.position.y = 0.127;
  const original = land.material;
  const calls = [];
  class Stub {
    constructor(options) {
      assert.equal(options.scene, scene);
      assert.equal(options.camera, camera);
      assert.equal(options.level, 0.127 * scale);
      assert.ok(options.shore.source.heightmap(0, 0) < options.level);
      assert.ok(options.shore.source.heightmap(72, 0) > options.level);
      this.mesh = new T.Mesh();
      this.ready = Promise.resolve();
    }
    applySwash(bank) {
      assert.notEqual(bank, original);
      calls.push("shore");
    }
    enableInteractive() {
      return true;
    }
    setPreset() {
      calls.push("preset");
    }
    update() {
      calls.push("update");
    }
    splash(p) {
      assert.equal(p.x, 24);
      calls.push("splash");
    }
    dispose() {
      calls.push("dispose");
    }
  }
  const adapter = createCozy(Stub, {
    scene,
    camera,
    land,
    water,
    inside: (x) => x < 1,
  });
  await adapter.ready;
  adapter.update(0.016, true, 0.5);
  assert.equal(water.visible, false);
  assert.notEqual(land.material, original);
  adapter.splash(new T.Vector3(24, 0, 0));
  adapter.update(0.016, false, 0.5);
  assert.equal(water.visible, true);
  assert.equal(land.material, original);
  adapter.dispose();
  assert.deepEqual(calls, ["shore", "preset", "update", "splash", "dispose"]);
});
