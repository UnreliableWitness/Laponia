import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { lake, woodland, shore, cabins, breeze } from "./details.js";

test("seasonal instances fit allocated buffers and the cabin clears a slope", () => {
  for (let season = 0; season < 4; season++) {
    const group = new T.Group();
    const height = (x) => 0.1 + x * 0.3;
    const floor = cabins(group, height, season === 3);
    assert.ok(floor >= height(0.13));
    woodland(
      group,
      [
        [0, 0.1, 0],
        [0.5, 0.1, 0.2],
      ],
      new T.Color("green"),
      new T.Color("olive"),
      season,
      () => 0.4,
    );
    shore(
      group,
      height,
      () => false,
      season,
      () => 0.8,
    );
    for (const obj of group.children) {
      assert.ok(obj.count <= obj.instanceMatrix.count);
      assert.ok(obj.instanceMatrix.array.every(Number.isFinite));
    }
  }
});
test("water shader hooks match installed Three.js for both modes and seasons", () => {
  for (const procedural of [false, true])
    for (const frozen of [false, true]) {
      const mesh = new T.Mesh(
        new T.PlaneGeometry(10, 10, 10, 10),
        new T.MeshStandardMaterial(),
      );
      lake(mesh, frozen, procedural ? () => -0.1 : null);
      const shader = { ...T.ShaderLib.standard, uniforms: {} };
      mesh.material.onBeforeCompile(shader);
      assert.equal(shader.uniforms.breeze, breeze);
      for (const source of [shader.vertexShader, shader.fragmentShader])
        assert.doesNotMatch(source, /\S[^\n]*#define STANDARD/);
      assert.match(shader.fragmentShader, /float glitter/);
      assert.match(shader.vertexShader, /lakeXZ=position.xz/);
      assert.equal(!!mesh.geometry.attributes.depthBelow, procedural);
    }
});

import { lakePass, mirrorEnabled, mirrorMatrix } from "./atmosphere.js";
test("reflections line up with the lake and restore renderer state", () => {
  const render = lakePass(false);
  const water = { visible: true };
  const camera = new T.PerspectiveCamera(48, 1.8, 0.008, 65);
  camera.position.set(0.66, 0.256, 0.86);
  camera.lookAt(0.105, 0.156, -0.12);
  const renderer = {
    shadowMap: { autoUpdate: true },
    clippingPlanes: [],
    getRenderTarget() {
      return null;
    },
    setRenderTarget(t) {
      this.target = t;
    },
    render(scene, mirror) {
      assert.equal(water.visible, false);
      assert.ok(Math.abs(mirror.position.y + camera.position.y) < 1e-7);
      const point = new T.Vector3(-0.2, 0.3, -0.25);
      const projected = point.clone().project(mirror);
      const surface = camera.position
        .clone()
        .lerp(
          point.clone().setY(-point.y),
          camera.position.y / (camera.position.y + point.y),
        )
        .applyMatrix4(mirrorMatrix.value);
      assert.ok(
        Math.hypot(projected.x - surface.x, projected.y - surface.y) < 1e-6,
      );
    },
  };
  render(renderer, {}, camera, water);
  assert.equal(water.visible, true);
  assert.equal(renderer.target, null);
  assert.equal(renderer.shadowMap.autoUpdate, true);
  assert.equal(renderer.clippingPlanes.length, 0);
  render(renderer, {}, camera, null);
  assert.equal(mirrorEnabled.value, false);
});

import { meshHeight, cascade, example } from "./falls.js";
test("waterfall follows the actual triangle split and spray stays finite", () => {
  const g = new T.PlaneGeometry(10, 10, 1, 1).rotateX(-Math.PI / 2);
  g.attributes.position.setY(3, 1);
  const height = meshHeight(g);
  assert.ok(Math.abs(height(-2, -2)) < 1e-10);
  assert.ok(Math.abs(height(2.5, 2.5) - 0.5) < 1e-10);
  const group = new T.Group();
  const falls = cascade(group, example, height, false);
  falls.update(2.1);
  for (const obj of group.children)
    assert.ok(obj.geometry.attributes.position.array.every(Number.isFinite));
});

test("mirror follows the mapped lake's nonzero elevation", () => {
  const camera = new T.PerspectiveCamera();
  camera.position.set(0.235, 0.309, -0.825);
  const renderer = {
    shadowMap: { autoUpdate: true },
    clippingPlanes: [],
    getRenderTarget() {
      return null;
    },
    setRenderTarget() {},
    render(_, mirror) {
      assert.ok(Math.abs(mirror.position.y - (2 * 0.127 - 0.309)) < 1e-8);
      assert.ok(Math.abs(this.clippingPlanes[0].constant + 0.1272) < 1e-8);
    },
  };
  lakePass(false)(renderer, {}, camera, {
    visible: true,
    position: { y: 0.127 },
  });
});

test("site-specific exteriors fit their instance buffers in summer and winter", () => {
  for (const winter of [false, true]) {
    const variants = new Set();
    for (const [site, index] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [2, 0],
    ]) {
      const group = new T.Group();
      cabins(
        group,
        (x, z) => 0.2 + 0.05 * x - 0.03 * z,
        winter,
        [[0, 0, 1]],
        site,
        index,
      );
      variants.add(group.children[0].count);
      for (const mesh of group.children) {
        assert.ok(mesh.count <= mesh.instanceMatrix.count);
        assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
      }
    }
    assert.equal(variants.size, 4);
  }
});
