// Google Earth Studio path: rendered frames as the background, 3D props / pins tracked
// with Earth Studio's "3D Camera Export" JSON (the file it writes for After Effects).
//
// Expected JSON shape (verify against your export; fields are read defensively):
//   { width, height, numFrames, cameraFrames: [{ position:{x,y,z}, rotation:{x,y,z}, coordinate:{latitude,longitude,altitude} }],
//     trackPoints: [{ name, position:{x,y,z}, coordinate:{...} }], (optional) fovVertical }
// Positions are assumed to be ECEF metres (|p| ≈ 6.37e6) and rotations Euler degrees.
// The rotation convention is the uncertain part: render with --debug and check that the
// green track-point circles sit on the track points visible in the footage. If they don't,
// try the other values of map.earthStudio.rotationOrder / yUp listed in references/earth-studio.md.
import * as THREE from 'three';
import { geodeticToEcef } from './geo.js';

export async function loadEarthStudio(es, projectBase) {
  const json = await (await fetch(projectBase + es.tracking)).json();
  const frames = json.cameraFrames || json.frames || [];
  if (!frames.length) throw new Error('Earth Studio JSON has no cameraFrames');
  const v = (p) => new THREE.Vector3(p.x, p.y, p.z);
  const first = v(frames[0].position);
  const isEcef = first.length() > 6.0e6;
  // Work relative to the first camera position to keep float32 precision.
  const origin = isEcef ? first.clone() : new THREE.Vector3();
  const order = es.rotationOrder || 'XYZ';
  const fov = es.fov ?? json.fovVertical ?? json.cameraFov ?? 34.5;

  const cams = frames.map((f) => {
    const pos = v(f.position).sub(origin);
    const r = f.rotation || { x: 0, y: 0, z: 0 };
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(r.x * Math.PI / 180, r.y * Math.PI / 180, r.z * Math.PI / 180, order));
    if (es.yUp === false) q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
    return { pos, q };
  });

  const tracks = {};
  for (const tp of json.trackPoints || []) tracks[tp.name] = v(tp.position).sub(origin);

  // world position for a place: an Earth Studio track point by name, else lat/lon/alt -> ECEF
  const placeToWorld = (p) => {
    if (p.track && tracks[p.track]) return tracks[p.track].clone();
    if (!isEcef) throw new Error(`place "${p.id}": tracking JSON is not ECEF, so give it "track": "<track point name>"`);
    const [x, y, z] = geodeticToEcef(p.lat, p.lon, p.alt ?? 0);
    return new THREE.Vector3(x, y, z).sub(origin);
  };
  // local "up" at a point (radial for ECEF, +y otherwise)
  const upAt = (w) => (isEcef ? w.clone().add(origin).normalize() : new THREE.Vector3(0, 1, 0));

  const pattern = es.frames; // e.g. "earthstudio/footage/fest_{####}.jpeg"
  const pad = (pattern.match(/\{(#+)\}/) || [, '####'])[1].length;
  const frameUrl = (i) => projectBase + pattern.replace(/\{#+\}/, String(i).padStart(pad, '0'));

  return {
    fov, tracks, placeToWorld, upAt, frameUrl,
    numFrames: frames.length,
    fps: es.fps || 30,
    start: es.startFrame ?? 0,
    applyCamera(camera, frameIndex) {
      const c = cams[Math.max(0, Math.min(cams.length - 1, frameIndex))];
      camera.position.copy(c.pos); camera.quaternion.copy(c.q);
      camera.fov = fov; camera.near = 1; camera.far = 5e6; camera.updateProjectionMatrix();
    },
  };
}
