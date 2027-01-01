import { lat, lon } from "./geography.js";
export const tileURL = (x, y) =>
  `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/11/${x}/${y}.png`;
export function tileGrid(cx = 0, cz = 0) {
  // World pixels, zoom 11. One scene unit corresponds to one kilometre.
  const size = 256 * 2 ** 11,
    rad = (lat * Math.PI) / 180;
  const x0 = ((lon + 180) / 360) * size,
    y0 = ((1 - Math.asinh(Math.tan(rad)) / Math.PI) * size) / 2;
  const scale = size / (40075 * Math.cos(rad));
  const left = Math.floor((x0 + (cx - 5) * scale - 0.5) / 256),
    top = Math.floor((y0 + (cz - 5) * scale - 0.5) / 256);
  const cells = [];
  for (let x = left; x <= (x0 + (cx + 5) * scale + 0.5) / 256; x++)
    for (let y = top; y <= (y0 + (cz + 5) * scale + 0.5) / 256; y++)
      cells.push([x, y]);
  return { x0, y0, left, top, scale, cells };
}
const downloads = new Map();
function loadTile(url) {
  if (!downloads.has(url)) {
    const pending = fetch(url, { signal: AbortSignal.timeout(15000) })
      .then((response) => {
        if (!response.ok) throw Error(response.status);
        return response.blob();
      })
      .catch((error) => {
        downloads.delete(url);
        throw error;
      });
    downloads.set(url, pending);
  }
  return downloads.get(url);
}
export async function elevations(cx = 0, cz = 0) {
  const local =
    typeof window === "undefined"
      ? {}
      : import.meta.glob("./scans/*.png", {
          eager: true,
          query: "?inline",
          import: "default",
        });
  const { x0, y0, left, top, scale, cells } = tileGrid(cx, cz);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 768;
  const ctx = canvas.getContext("2d"),
    jobs = [];
  async function tile(x, y) {
    const url = local[`./scans/${x}-${y}.png`] || tileURL(x, y);
    const img = await createImageBitmap(await loadTile(url), {
      colorSpaceConversion: "none",
    });
    ctx.drawImage(img, (x - left) * 256, (y - top) * 256);
    img.close();
  }
  for (const [x, y] of cells) jobs.push(tile(x, y));
  await Promise.all(jobs);
  const pixels = ctx.getImageData(0, 0, 768, 768).data;
  function h(x, y) {
    const i = 4 * (y * 768 + x);
    return pixels[i] * 256 + pixels[i + 1] + pixels[i + 2] / 256 - 32768;
  }
  return (x, z) => {
    const u = x0 + x * scale - left * 256 - 0.5,
      v = y0 + z * scale - top * 256 - 0.5;
    const a = Math.floor(u),
      b = Math.floor(v),
      t = u - a,
      s = v - b;
    const row = (j) => h(a, j) * (1 - t) + h(a + 1, j) * t;
    return (row(b) * (1 - s) + row(b + 1) * s - 650) * 0.001;
  };
}

export async function forecast(place = { lat, lon }) {
  const url =
    "https://api.open-meteo.com/v1/forecast?latitude=" +
    place.lat +
    "&longitude=" +
    place.lon +
    "&current=temperature_2m,precipitation,cloud_cover,wind_speed_10m&wind_speed_unit=ms";
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw Error(response.status);
  return (await response.json()).current;
}
