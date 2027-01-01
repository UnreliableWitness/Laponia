import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { landscape } from "./landscape.js";
import { horizonPanels, panels, stops } from "./region.js";
import { elevations, forecast } from "./data.js";
import { fetchMap, masks } from "./geography.js";
import { applyScans } from "./surfaces.js";
import { skyDome, overcast } from "./atmosphere.js";
import { breeze, gust, touchWater } from "./water.js";
import { scale, createCozy } from "./cozy.js";

const $ = (id) => document.getElementById(id);
const Water = import.meta.glob("./water-engine/entry.js", { eager: true })[
  "./water-engine/entry.js"
]?.Water;
const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.07;
document.body.append(renderer.domElement);
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(44, 1, 0.025, 12000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.screenSpacePanning = false;
controls.enableDamping = true;
controls.minDistance = 0.014 * scale;
controls.maxDistance = 140 * scale;
controls.maxPolarAngle = 1.5;
const sky = skyDome();
const sun = new T.DirectionalLight(0xffdfac, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.normalBias = 0.011;
scene.add(
  sky,
  sun,
  sun.target,
  new T.HemisphereLight(0xe0eeff, 0xffc391, 1.58),
);
scene.fog = new T.FogExp2(0xd0d5d5, 0);
const overview = new T.Vector3(-5, 0.26, 10);
let map,
  cozy,
  flight,
  active = -1,
  season = 1,
  wind = 0.4,
  mode = 0,
  conditions,
  weatherIndex = 0,
  ready = false;
const tiles = [],
  horizon = [];
const pins = stops.map((stop, i) => {
  const b = document.createElement("button");
  b.textContent = stop.name;
  b.className = "pin";
  b.onclick = $("stop" + i).onclick = () => go(i);
  $("markers").append(b);
  return b;
});
function overviewDistance() {
  return Math.max(55, 45 / camera.aspect);
}
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  if (ready) cozy?.resize().catch(console.warn);
}
resize();
window.onresize = resize;
function go(index, instant = false) {
  const site = map?.sites[index];
  const lake = index === -2;
  if (lake && !map?.water) return;
  active = index;
  const target = lake
    ? new T.Vector3(0.65, map.level + 0.095, -1.62)
    : site
      ? site.target.clone()
      : overview.clone();
  const offset = lake
    ? new T.Vector3(-0.415, 0.088, 0.795)
    : site
      ? new T.Vector3(
          ...[
            [0.033, 0.007, 0.014],
            [0.006, 0.008, 0.042],
            [0.051, 0.009, 0.008],
          ][index],
        ).multiplyScalar(Math.max(1, 0.86 / camera.aspect))
      : new T.Vector3(0.21, 0.89, 0.41)
          .normalize()
          .multiplyScalar(overviewDistance());
  const to = target.multiplyScalar(scale);
  flight = {
    to,
    offset: offset.multiplyScalar(scale),
    from: controls.target.clone(),
    start: camera.position.clone().sub(controls.target),
    time: 0,
  };
  if (instant) {
    controls.target.copy(to);
    camera.position.copy(to).add(offset);
    controls.update();
    flight = null;
  }
  $("place").textContent = lake
    ? "Alesjaure"
    : site
      ? stops[index].name
      : "Kungsleden";
  $("meta").textContent = site
    ? "STF · " +
      stops[index].lat.toFixed(3) +
      "° N · " +
      stops[index].lon.toFixed(3) +
      "° E"
    : lake
      ? "ALESJAURE · LAKESHORE"
      : "SWEDISH LAPLAND · 20 × 30 KM";
  document
    .querySelectorAll("nav button")
    .forEach((b, i) => b.classList.toggle("on", i === index + 1));
  const next = site ? index : 0;
  if (weatherIndex !== next) {
    weatherIndex = next;
    conditions = null;
    refresh();
  }
}
controls.addEventListener("start", () => (flight = null));
$("fit").onclick = () => go(-1);
$("lake").onclick = () => go(-2);
for (const [id, k] of [
  ["plus", 0.65],
  ["minus", 1.55],
])
  $(id).onclick = () => {
    flight = null;
    camera.position.sub(controls.target).multiplyScalar(k).add(controls.target);
    controls.update();
  };
go(-1, true);
function move(dt) {
  if (flight) {
    const f = flight;
    f.time = Math.min(1, f.time + dt / 1.45);
    const a = T.MathUtils.smootherstep(f.time, 0, 1);
    controls.target.lerpVectors(f.from, f.to, a);
    const v = f.start
      .clone()
      .normalize()
      .lerp(f.offset.clone().normalize(), a)
      .normalize();
    const radius = Math.exp(
      T.MathUtils.lerp(
        Math.log(f.start.length()),
        Math.log(f.offset.length()),
        a,
      ),
    );
    v.multiplyScalar(radius);
    v.y += Math.sin(a * Math.PI) * f.from.distanceTo(f.to) * 0.4;
    camera.position.copy(controls.target).add(v);
    if (f.time === 1) flight = null;
  }
  controls.update();
  const x = camera.position.x / scale,
    z = camera.position.z / scale;
  if (map)
    camera.position.y = Math.max(
      camera.position.y,
      (map.height(x, z) + 0.002) * scale,
    );
  camera.lookAt(controls.target);
}
function rebuild() {
  ready = false;
  cozy?.dispose();
  cozy = null;
  if (map) {
    scene.remove(map.root);
    map.dispose();
  }
  map = landscape(tiles, season, horizon);
  scene.add(map.root);
  $("lake").disabled = !map.water;
  for (let i = 0; i < 3; i++) $("stop" + i).disabled = !map.sites[i];
  $("engine").disabled = !Water || !map.water || season === 3;
  $("waves").disabled = season === 3;
  $("waterStatus").textContent =
    season === 3
      ? "Frozen"
      : !Water
        ? "Laponia water"
        : "Laponia · preparing Cozy Water";
  if (!$("engine").disabled) {
    try {
      const instance = createCozy(Water, { scene, renderer, camera, ...map });
      cozy = instance;
      instance.ready
        .then(() => {
          if (cozy === instance) ready = true;
        })
        .catch((e) => {
          if (cozy === instance) failWater(e);
        });
    } catch (e) {
      failWater(e);
    }
  }
}
function failWater(e) {
  console.warn(e);
  cozy?.dispose();
  cozy = null;
  ready = false;
  renderer.setRenderTarget(null);
  $("waterStatus").textContent = "Laponia · Cozy Water unavailable";
}
let data;
async function load() {
  $("retry").hidden = true;
  $("coverage").textContent = "Loading Kungsleden…";
  const jobs = [...panels, ...horizonPanels]
    .filter(
      (p) => ![...tiles, ...horizon].some((t) => t.x === p.x && t.z === p.z),
    )
    .map(async (p) => {
      const height = await elevations(p.x, p.z);
      const target = panels.includes(p) ? tiles : horizon;
      target.push({ ...p, height });
    });
  if (!data) jobs.push(fetchMap(true).then((d) => (data = d)));
  const results = await Promise.allSettled(jobs);
  for (const r of results) if (r.status === "rejected") console.warn(r.reason);
  if (data) for (const t of tiles) t.map ??= masks(data, t.x, t.z);
  rebuild();
  const partial = horizon.length < horizonPanels.length;
  const incomplete = tiles.length < 6 || !data || partial;
  $("retry").hidden = !incomplete;
  $("coverage").textContent = incomplete
    ? tiles.length +
      "/6 sections" +
      (partial ? " · Distant terrain incomplete" : "") +
      (data ? "" : " · Paths unavailable")
    : "";
}
applyScans();
$("season").selectedIndex = 1;
$("season").onchange = () => {
  season = $("season").selectedIndex;
  if (map) rebuild();
};
$("retry").onclick = load;
load();
const rain = new T.BufferGeometry();
const drops = new T.Float32BufferAttribute(
  Array.from({ length: 4500 }, () => Math.random() * 2 - 1),
  3,
);
rain.setAttribute("position", drops);
const shower = new T.Points(
  rain,
  new T.PointsMaterial({ transparent: true, opacity: 0.75 }),
);
scene.add(shower);
let fall = 1;
function weather() {
  const live = !mode && conditions;
  const frost = live ? conditions.temperature_2m <= 0 : mode === 3;
  const cloud = live ? conditions.cloud_cover / 100 : mode >= 2 ? 0.88 : 0.1;
  $("weather").textContent = live
    ? conditions.temperature_2m + "°C · " + conditions.wind_speed_10m + " m/s"
    : ["☀ Clear", "☀ Clear", "☂ Rain", "❄ Snow"][mode];
  $("status").innerHTML = live
    ? '<a href="https://open-meteo.com/">Open-Meteo</a> · ' +
      stops[weatherIndex].name
    : mode
      ? "Preview · Click to cycle"
      : "Preview · Forecast offline";
  shower.visible = live ? conditions.precipitation > 0 : mode >= 2;
  wind = live ? conditions.wind_speed_10m * 0.09 : 0.4;
  fall = frost ? 0.32 : 1.75;
  shower.material.size = frost ? 0.15 : 0.07;
  sun.intensity = 2.75 - cloud * 1.95;
  overcast.value = cloud;
}
async function refresh() {
  const i = weatherIndex;
  try {
    const c = await forecast(stops[i]);
    if (i === weatherIndex) conditions = c;
  } catch {
    if (i === weatherIndex) conditions = null;
  }
  weather();
}
$("weather").onclick = () => {
  mode = (mode + 1) % 4;
  weather();
};
weather();
refresh();
setInterval(refresh, 900000);
const ray = new T.Raycaster();
function aim(e) {
  ray.setFromCamera(
    {
      x: (e.clientX / innerWidth) * 2 - 1,
      y: 1 - (e.clientY / innerHeight) * 2,
    },
    camera,
  );
}
renderer.domElement.ondblclick = (e) => {
  if (!map) return;
  aim(e);
  const hit = ray.intersectObjects(
    tiles.map((t) => t.terrain),
    false,
  )[0];
  if (!hit) return;
  flight = {
    from: controls.target.clone(),
    start: camera.position.clone().sub(controls.target),
    to: hit.point,
    offset: camera.position.clone().sub(controls.target).multiplyScalar(0.38),
    time: 0,
  };
};
let lastTouch = -1000;
function splash(e) {
  if (
    !map?.water ||
    season === 3 ||
    e.timeStamp - lastTouch < 170 ||
    (e.buttons && e.type !== "pointerdown")
  )
    return;
  aim(e);
  const p = ray.ray.intersectPlane(
    new T.Plane(new T.Vector3(0, 1, 0), -map.water.position.y * scale),
    new T.Vector3(),
  );
  if (!p || !map.inside(p.x / scale, p.z / scale)) return;
  if (ready && !map.water.visible) cozy.splash(p);
  else touchWater(p.divideScalar(scale));
  lastTouch = e.timeStamp;
}
renderer.domElement.onpointermove = splash;
renderer.domElement.onpointerdown = splash;

let last = 0;
const direction = new T.Vector3(-7, 5.3, 5).normalize();
renderer.setAnimationLoop((time) => {
  const dt = Math.min(0.12, (time - last) / 1000);
  last = time;
  move(dt);
  const eye = camera.position.clone().divideScalar(scale);
  const center = controls.target.clone().divideScalar(scale);
  const distance = eye.distanceTo(center);
  const near = distance < 10;
  document.body.classList.toggle("near", near);
  sky.visible = near;
  scene.fog.density = near
    ? ((0.068 + overcast.value * 0.085) / scale) * Math.min(1, 2 / distance)
    : 0;
  const span = scale * Math.max(0.27, distance * 1.15);
  sun.target.position.copy(controls.target);
  sun.position
    .copy(controls.target)
    .addScaledVector(direction, span + scale * 4);
  const lens = sun.shadow.camera;
  Object.assign(lens, {
    left: -span,
    right: span,
    top: span,
    bottom: -span,
    near: 0.1,
    far: 2 * span + scale * 10,
  });
  lens.updateProjectionMatrix();
  if (shower.visible) {
    shower.position.copy(controls.target);
    shower.scale.setScalar(Math.max(1, distance) * scale);
    for (let i = 0; i < drops.count; i++) {
      drops.setY(i, ((drops.getY(i) + 3 - dt * fall) % 2) - 1);
      drops.setX(i, ((drops.getX(i) + 3 + dt * wind * 0.18) % 2) - 1);
    }
    drops.needsUpdate = true;
  }
  const modeIndex = $("waves").selectedIndex;
  gust.value = [
    T.MathUtils.clamp(0.43 + wind * 0.68, 0.37, 1.35),
    0.045,
    0.64,
    1.56,
  ][modeIndex];
  breeze.value += dt * (0.7 + 0.47 * gust.value);
  if (map)
    map.update(
      eye,
      center,
      distance,
      time * 0.001,
      wind,
      $("trail").checked,
      $("paths").checked,
    );
  if (ready) {
    try {
      const active =
        $("engine").checked && near && Math.hypot(center.x, center.z) < 4.8;
      cozy.update(
        dt,
        active,
        [T.MathUtils.clamp(0.82 - wind * 0.32, 0.18, 0.85), 0.97, 0.55, 0.13][
          modeIndex
        ],
      );
      const label = active ? "Cozy Water · On" : "Laponia · Regional water";
      if ($("waterStatus").textContent !== label)
        $("waterStatus").textContent = label;
    } catch (e) {
      failWater(e);
    }
  }
  renderer.render(scene, camera);
  pins.forEach((pin, i) => {
    const site = map?.sites[i];
    if (!site) {
      pin.hidden = true;
      return;
    }
    const pos = site.target.clone();
    pos.y += 0.08;
    pos.multiplyScalar(scale).project(camera);
    pin.hidden =
      distance < 1.6 ||
      Math.abs(pos.x) > 0.95 ||
      Math.abs(pos.y) > 0.96 ||
      Math.abs(pos.z) > 1;
    pin.style.left = (pos.x + 1) * 50 + "%";
    pin.style.top = (1 - pos.y) * 50 + "%";
  });
});
