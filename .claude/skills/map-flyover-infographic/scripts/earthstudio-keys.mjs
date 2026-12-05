#!/usr/bin/env node
// Turn the storyboard's camera keys into a keyframe sheet the user can type into
// Google Earth Studio: per key, the frame number, Camera Position (lat, lon, alt) and
// Camera Target (lat, lon, alt). Using position + target avoids any heading/tilt
// convention mismatch. Target altitude is sea level + targetAlt (Earth Studio clamps
// to the ground anyway, so treat it as "on the ground").
//
//   node earthstudio-keys.mjs project/storyboard.json [--csv]
import fs from 'node:fs';
import path from 'node:path';

const sbPath = process.argv[2];
if (!sbPath) { console.error('usage: earthstudio-keys.mjs <storyboard.json> [--csv]'); process.exit(1); }
const sb = JSON.parse(fs.readFileSync(path.resolve(sbPath), 'utf8'));
const fps = sb.meta?.fps || 30;
const places = Object.fromEntries((sb.places || []).map((p) => [p.id, p]));
const D2R = Math.PI / 180;

const rows = (sb.camera?.keys || []).map((k) => {
  const tgt = typeof k.target === 'string' ? places[k.target] : k.target;
  if (!tgt) throw new Error('every key needs a target for this export');
  const range = k.range ?? sb.camera?.defaults?.range ?? 20000;
  const tilt = (k.tilt ?? sb.camera?.defaults?.tilt ?? 45) * D2R, hdg = (k.heading ?? 0) * D2R;
  const lift = k.targetAlt ?? 0;
  const horiz = range * Math.sin(tilt), alt = lift + range * Math.cos(tilt);
  // camera sits behind the target, opposite the viewing heading
  const lat = tgt.lat - (Math.cos(hdg) * horiz) / 111320;
  const lon = tgt.lon - (Math.sin(hdg) * horiz) / (111320 * Math.cos(tgt.lat * D2R));
  return { frame: Math.round(k.t * fps), time: k.t, camLat: lat, camLon: lon, camAlt: alt, tgtLat: tgt.lat, tgtLon: tgt.lon, tgtAlt: lift, label: typeof k.target === 'string' ? k.target : '' };
});

const f = (x, d) => x.toFixed(d);
if (process.argv.includes('--csv')) {
  console.log('frame,time_s,camera_lat,camera_lon,camera_alt_m,target_lat,target_lon,target_alt_m,target');
  for (const r of rows) console.log([r.frame, r.time, f(r.camLat, 6), f(r.camLon, 6), f(r.camAlt, 0), f(r.tgtLat, 6), f(r.tgtLon, 6), f(r.tgtAlt, 0), r.label].join(','));
} else {
  console.log(`Earth Studio keyframe sheet — ${fps} fps, ${Math.round((sb.meta?.duration || 20) * fps)} frames total`);
  console.log('frame  time   camera lat / lon / alt (m)            target lat / lon / alt (m)          place');
  for (const r of rows)
    console.log(`${String(r.frame).padStart(5)}  ${f(r.time, 2).padStart(5)}s  ${f(r.camLat, 6)}, ${f(r.camLon, 6)}, ${f(r.camAlt, 0).padStart(6)}    ${f(r.tgtLat, 6)}, ${f(r.tgtLon, 6)}, ${f(r.tgtAlt, 0).padStart(4)}    ${r.label}`);
}
