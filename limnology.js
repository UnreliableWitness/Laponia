// Pick the polygon containing a point in the central basin, including island holes.
export function contains(rings, x, z) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [a, b] = ring[i],
        [c, d] = ring[j];
      if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a)
        inside = !inside;
    }
  }
  return inside;
}

// DEM products describe the reflective surface, not bathymetry. Use the robust
// interior level and a separate, explicitly synthetic depth for the optical model.
export function basinLevel(height, inside) {
  const samples = [];
  for (let x = 0.32; x < 0.95; x += 0.055)
    for (let z = -1; z > -1.9; z -= 0.06) {
      if (inside(x, z)) samples.push(height(x, z));
    }
  return samples.sort((a, b) => a - b)[Math.floor(samples.length / 2)];
}
