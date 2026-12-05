// Camera keyframes -> smooth path. Every key is reduced to an orbit around a ground target:
//   target (lat/lon), range (m from target), heading (deg, 0 = looking north, clockwise),
//   tilt (deg, 0 = looking straight down, 90 = level with the horizon), fov (vertical deg).
// Keys may instead give a camera position {lat, lon, alt, heading, tilt} (Earth Studio style);
// it is converted to the orbit form. Interpolation: time-aware Catmull-Rom (cubic Hermite),
// zero velocity at the first and last key and at keys marked "stop": true.
const D2R = Math.PI / 180;
const CH = ['lat', 'lon', 'lnr', 'heading', 'tilt', 'fov', 'lift'];

export function normaliseKeys(keys, resolvePlace, defaults = {}) {
  const out = keys.map((k) => {
    let lat, lon, range, lift = k.targetAlt ?? 0;
    const tilt = k.tilt ?? defaults.tilt ?? 45, heading = k.heading ?? 0;
    if (k.target != null) {
      const p = typeof k.target === 'string' ? resolvePlace(k.target) : k.target;
      lat = p.lat; lon = p.lon; range = k.range ?? defaults.range ?? 20000;
    } else if (k.alt != null) {
      // camera position given: drop the view ray to the ground (sea level) to find the target
      const tt = Math.min(tilt, 80) * D2R;
      range = k.alt / Math.cos(tt);
      const d = k.alt * Math.tan(tt);
      lat = k.lat + (Math.cos(heading * D2R) * d) / 111320;
      lon = k.lon + (Math.sin(heading * D2R) * d) / (111320 * Math.cos(k.lat * D2R));
    } else throw new Error('camera key needs "target" (+range) or "lat/lon/alt"');
    return { t: k.t, stop: !!k.stop, lat, lon, lnr: Math.log(range), heading, tilt, fov: k.fov ?? defaults.fov ?? 35, lift };
  }).sort((a, b) => a.t - b.t);
  for (let i = 1; i < out.length; i++) { // shortest way round for heading
    while (out[i].heading - out[i - 1].heading > 180) out[i].heading -= 360;
    while (out[i].heading - out[i - 1].heading < -180) out[i].heading += 360;
  }
  return out;
}

export function sampleCamera(keys, t) {
  const n = keys.length;
  if (n === 1 || t <= keys[0].t) return toState(keys[0]);
  if (t >= keys[n - 1].t) return toState(keys[n - 1]);
  let i = 0;
  while (t > keys[i + 1].t) i++;
  const a = keys[i], b = keys[i + 1], h = b.t - a.t, s = (t - a.t) / h;
  const tangent = (j, ch) => {
    const k = keys[j];
    if (j === 0 || j === n - 1 || k.stop) return 0;
    return (keys[j + 1][ch] - keys[j - 1][ch]) / (keys[j + 1].t - keys[j - 1].t);
  };
  const s2 = s * s, s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
  const st = {};
  for (const ch of CH) st[ch] = h00 * a[ch] + h10 * h * tangent(i, ch) + h01 * b[ch] + h11 * h * tangent(i + 1, ch);
  return toState(st);
}

const toState = (k) => ({ lat: k.lat, lon: k.lon, range: Math.exp(k.lnr), heading: k.heading, tilt: k.tilt, fov: k.fov, lift: k.lift });

// Place a THREE camera given the orbit state and the scene-space target point.
export function applyOrbit(camera, state, targetVec) {
  const h = state.heading * D2R, tl = state.tilt * D2R;
  // view direction: forward (north = -z) tipped down by (90 - tilt)
  const dx = Math.sin(h) * Math.sin(tl), dy = -Math.cos(tl), dz = -Math.cos(h) * Math.sin(tl);
  camera.position.set(targetVec.x - dx * state.range, targetVec.y - dy * state.range, targetVec.z - dz * state.range);
  camera.up.set(Math.sin(h), 0, -Math.cos(h)).multiplyScalar(Math.cos(tl)).add({ x: 0, y: Math.sin(tl) + 1e-6, z: 0 }).normalize();
  camera.lookAt(targetVec);
  camera.fov = state.fov;
  camera.near = Math.max(1, state.range / 2000);
  camera.far = state.range * 40 + 200000;
  camera.updateProjectionMatrix();
}
