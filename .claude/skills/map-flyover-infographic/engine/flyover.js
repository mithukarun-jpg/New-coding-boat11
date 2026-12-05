// Map flyover infographic engine. Loads a storyboard JSON, builds the 3D map (or the
// Earth Studio footage + tracked camera), props, routes, pins and cards, and exposes
//   window.flyover = { ready, error, seek(t) -> Promise }
// which the renderer calls once per output frame.
import * as THREE from 'three';
import { LocalFrame } from './geo.js';
import { buildTerrain } from './terrain.js';
import { buildProp } from './props.js';
import { normaliseKeys, sampleCamera, applyOrbit } from './camera.js';
import { loadEarthStudio } from './earthstudio.js';
import { Cards, envelope, ease, clamp01 } from './cards.js';

const D2R = Math.PI / 180;
const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');
const PROJECT = '/project/';
window.flyover = { ready: false, error: null };

async function main() {
  const sb = await (await fetch(params.get('sb'))).json();
  const meta = sb.meta || {}, map = sb.map || {}, theme = sb.theme || {};
  const W = innerWidth, H = innerHeight, duration = meta.duration || 20;

  // ---- type scale + theme
  document.documentElement.style.fontSize = `${(Math.min(W, H) / 1080) * 16}px`;
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries({ accent: theme.accent, 'accent-2': theme.accent2, panel: theme.panel, text: theme.text, muted: theme.muted, font: theme.font, display: theme.displayFont, radius: theme.radius }))
    if (v) root.setProperty('--' + k, v);
  if (theme.css) { const s = document.createElement('style'); s.textContent = theme.css; document.head.appendChild(s); }

  // ---- places
  const places = {};
  for (const p of sb.places || []) places[p.id] = p;
  const resolvePlace = (ref) => {
    if (typeof ref === 'string') { if (!places[ref]) throw new Error(`unknown place "${ref}"`); return places[ref]; }
    return ref;
  };

  // ---- renderer / scene
  const isES = map.mode === 'earthstudio';
  const canvas = document.getElementById('gl');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: isES, preserveDrawingBuffer: true, logarithmicDepthBuffer: !isES });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = map.exposure ?? 1.05;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, W / H, 1, 1e6);

  const sky = map.sky || ['#6fa4d8', '#dbe9f2'];
  if (!isES) {
    const c = document.createElement('canvas'); c.width = 2; c.height = 256;
    const g = c.getContext('2d'), grd = g.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0, sky[0]); grd.addColorStop(0.75, sky[1]); grd.addColorStop(1, sky[1]);
    g.fillStyle = grd; g.fillRect(0, 0, 2, 256);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    scene.background = tex;
    scene.fog = new THREE.Fog(sky[1], 1, 2);
  }
  const sunAz = (map.sun?.azimuth ?? 225) * D2R, sunEl = (map.sun?.elevation ?? 40) * D2R;
  scene.add(new THREE.HemisphereLight('#ffffff', '#8a8f80', map.sun?.ambient ?? 1.1));

  // ---- world: terrain or Earth Studio
  let groundWorld, upAt, es = null, terrain = null, cameraKeys = null, sun;
  if (isES) {
    es = await loadEarthStudio(map.earthStudio || map, PROJECT);
    groundWorld = (p, lift = 0) => { const w = es.placeToWorld(p); return w.add(es.upAt(w).multiplyScalar(lift)); };
    upAt = (w) => es.upAt(w);
    sun = new THREE.DirectionalLight('#ffffff', 2.4);
    camera.add(sun); sun.position.set(0.5, 1, 0.3); scene.add(camera); // light rides with the camera
  } else {
    const b = map.bounds;
    if (!b) throw new Error('map.bounds {west,south,east,north} is required');
    const frame = new LocalFrame((b.north + b.south) / 2, (b.east + b.west) / 2);
    terrain = await buildTerrain(map, frame);
    scene.add(terrain.mesh);
    // coarse surround so wide / low-tilt shots never see the edge of the detailed tile block
    if (map.surround !== false) {
      const f = map.surround ?? 2, w = b.east - b.west, h = b.north - b.south;
      const outer = await buildTerrain({ ...map, zoom: Math.max(3, terrain.zoom - 2), smooth: 1,
        bounds: { west: b.west - w * f, east: b.east + w * f, south: b.south - h * f, north: b.north + h * f } }, frame);
      outer.mesh.position.y = -4 * terrain.exag;
      outer.mesh.material.polygonOffset = true; outer.mesh.material.polygonOffsetFactor = 4; outer.mesh.material.polygonOffsetUnits = 4;
      scene.add(outer.mesh);
    }
    const ex = terrain.extent, span = Math.max(ex.maxX - ex.minX, ex.maxZ - ex.minZ);
    const skirt = new THREE.Mesh(new THREE.PlaneGeometry(span * 30, span * 30), new THREE.MeshBasicMaterial({ color: map.outsideColor || sky[1], fog: true }));
    skirt.rotation.x = -Math.PI / 2; skirt.position.y = -60 * terrain.exag; scene.add(skirt);
    groundWorld = (p, lift = 0) => {
      const [x, z] = frame.xz(p.lat, p.lon);
      return new THREE.Vector3(x, terrain.heightAt(p.lat, p.lon) * terrain.exag + (p.alt ?? 0) + lift, z);
    };
    upAt = () => new THREE.Vector3(0, 1, 0);
    sun = new THREE.DirectionalLight('#fff6e8', map.sun?.intensity ?? 1.6);
    sun.position.set(Math.sin(sunAz) * Math.cos(sunEl), Math.sin(sunEl), -Math.cos(sunAz) * Math.cos(sunEl)).multiplyScalar(1e5);
    scene.add(sun);
    cameraKeys = normaliseKeys(sb.camera?.keys || [], resolvePlace, sb.camera?.defaults);
    if (!cameraKeys.length) throw new Error('camera.keys is empty');
  }

  // ---- props
  const props = [];
  for (const pc of sb.props || []) {
    const obj = await buildProp(pc, PROJECT);
    const holder = new THREE.Group(); holder.add(obj);
    const at = resolvePlace(pc.at);
    const off = pc.offset || [0, 0]; // metres east, north
    const place = { ...at, lat: at.lat + off[1] / 111320, lon: at.lon + off[0] / (111320 * Math.cos(at.lat * D2R)) };
    const pos = groundWorld(place, pc.lift ?? 0);
    holder.position.copy(pos);
    const up = upAt(pos);
    holder.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
    obj.rotation.y = -(pc.heading ?? 0) * D2R;
    scene.add(holder);
    props.push({ pc, holder, obj, size: pc.size ?? 300 });
  }

  // ---- routes (animated draped / arced lines)
  const routes = [];
  for (const rc of sb.routes || []) {
    const stops = rc.path.map(resolvePlace);
    const pts = [];
    const N = rc.samples ?? 160;
    for (let s = 0; s < stops.length - 1; s++) {
      for (let i = 0; i <= N; i++) {
        if (s > 0 && i === 0) continue;
        const u = i / N, a = stops[s], b = stops[s + 1];
        const p = { lat: a.lat + (b.lat - a.lat) * u, lon: a.lon + (b.lon - a.lon) * u, alt: 0 };
        const arc = (rc.arc ?? 0) * Math.sin(Math.PI * u);
        pts.push(groundWorld(p, (rc.lift ?? 40) + arc));
      }
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const segs = pts.length * 2, radial = 8;
    const mk = (r, color, opacity) => {
      const m = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, r, radial, false),
        new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1, fog: false }));
      scene.add(m); return m;
    };
    const width = rc.width ?? 60;
    routes.push({ rc, segs, radial, core: mk(width / 2, rc.color || '#ffcc33', 1), glow: mk(width * 1.6, rc.color || '#ffcc33', 0.25) });
  }

  // ---- pins (HTML labels anchored to 3D points)
  const pinRoot = document.getElementById('pins');
  const pins = (sb.places || []).filter((p) => p.label || p.pin).map((p) => {
    const L = typeof p.label === 'object' ? p.label : { name: p.label ?? p.name };
    const el = document.createElement('div');
    el.className = 'pin' + (L.sub || L.icon ? '' : ' simple');
    if (p.color) el.style.setProperty('--pin-color', p.color);
    const stem = L.stem ?? 5; // rem
    el.innerHTML = `<div class="pulse"></div><div class="dot"></div><div class="stem" style="height:${stem}rem"></div>
      <div class="lbl glass" style="bottom:${stem}rem">${L.icon ? `<div class="ic">${L.icon}</div>` : ''}<div><div class="nm"></div>${L.sub ? '<div class="sb"></div>' : ''}</div></div>`;
    el.querySelector('.nm').textContent = L.name ?? p.name ?? p.id;
    if (L.sub) el.querySelector('.sb').textContent = L.sub;
    pinRoot.appendChild(el);
    return { p, L, el, stemEl: el.querySelector('.stem'), lbl: el.querySelector('.lbl'), pulse: el.querySelector('.pulse'),
      world: groundWorld(p, p.pinLift ?? 0) };
  });

  // ---- Earth Studio debug markers
  const dbgTracks = [];
  if (es && DEBUG) for (const [name, w] of Object.entries(es.tracks)) {
    const d = document.createElement('div'); d.className = 'track-dbg'; d.innerHTML = `<span>${name}</span>`;
    pinRoot.appendChild(d); dbgTracks.push({ d, w });
  }

  const cards = new Cards(document.getElementById('cards'), sb.cards || [], duration);
  const bg = document.getElementById('bg-frame');
  if (!isES) bg.style.display = 'none';
  if (params.has('overlay')) { // cards + pins only, on a transparent page
    for (const id of ['gl', 'bg-frame']) document.getElementById(id).style.visibility = 'hidden';
    document.querySelector('.vignette').style.display = 'none';
    document.documentElement.style.background = document.body.style.background = 'transparent';
  }
  const dbg = DEBUG ? Object.assign(document.createElement('div'), { id: 'debug' }) : null;
  if (dbg) document.getElementById('stage').appendChild(dbg);
  const v3 = new THREE.Vector3();
  const project = (w) => { v3.copy(w).project(camera); return { x: (v3.x + 1) / 2 * W, y: (1 - v3.y) / 2 * H, front: v3.z < 1 && v3.z > -1 }; };

  async function seek(t) {
    let camInfo = '';
    if (es) {
      const fi = es.start + Math.round(t * es.fps);
      es.applyCamera(camera, fi);
      camera.updateMatrixWorld();
      const url = es.frameUrl(fi);
      if (bg.dataset.src !== url) { bg.dataset.src = url; bg.src = url; await bg.decode().catch(() => {}); }
      camInfo = `frame ${fi}`;
    } else {
      const st = sampleCamera(cameraKeys, t);
      const target = groundWorld({ lat: st.lat, lon: st.lon }, st.lift);
      applyOrbit(camera, st, target);
      camera.updateMatrixWorld();
      scene.fog.near = st.range * (map.fogNear ?? 1.6);
      scene.fog.far = st.range * (map.fogFar ?? 7);
      camInfo = `lat ${st.lat.toFixed(4)} lon ${st.lon.toFixed(4)} range ${st.range.toFixed(0)} hdg ${st.heading.toFixed(1)} tilt ${st.tilt.toFixed(1)}`;
    }

    for (const { pc, holder, obj, size } of props) {
      const v = pc.in == null ? 1 : t < pc.in ? 0 : ease.back(clamp01((t - pc.in) / (pc.dIn ?? 0.7)));
      const o = pc.out == null ? 1 : 1 - ease.inOut(clamp01((t - pc.out) / 0.4));
      const s = Math.max(1e-4, v * o) * size;
      holder.visible = v * o > 0.001;
      holder.scale.setScalar(s);
      obj.rotation.y = -(pc.heading ?? 0) * D2R + (pc.spin ?? 0) * D2R * t;
      obj.position.y = pc.bob ? Math.sin(t * 2.2) * pc.bob / size : 0;
      obj.traverse((c) => c.userData.tick && c.userData.tick(t));
      if (obj.userData.tick) obj.userData.tick(t);
    }

    for (const r of routes) {
      const p = clamp01((t - (r.rc.in ?? 0)) / (r.rc.dur ?? 3));
      const n = Math.floor(ease.inOut(p) * r.segs) * r.radial * 6;
      r.core.geometry.setDrawRange(0, n); r.glow.geometry.setDrawRange(0, n);
      const vis = r.rc.out == null ? 1 : 1 - clamp01((t - r.rc.out) / 0.4);
      r.core.visible = r.glow.visible = n > 0 && vis > 0;
      r.core.material.opacity = vis; r.core.material.transparent = vis < 1; r.glow.material.opacity = 0.25 * vis;
    }

    for (const pn of pins) {
      const v = envelope(t, pn.p.in ?? 0, pn.p.out ?? null, 0.7, 0.4);
      const sp = project(pn.world);
      pn.el.style.display = v > 0.001 && sp.front ? '' : 'none';
      if (v <= 0.001 || !sp.front) continue;
      pn.el.style.transform = `translate(${sp.x}px, ${sp.y}px)`;
      pn.el.style.opacity = clamp01(v * 1.5);
      const sv = clamp01((t - (pn.p.in ?? 0)) / 0.5);
      pn.stemEl.style.transform = `scaleY(${ease.out(sv)})`;
      const lv = clamp01((t - (pn.p.in ?? 0) - 0.3) / 0.5);
      pn.lbl.style.opacity = lv * (1 - (pn.p.out != null ? clamp01((t - pn.p.out + 0.4) / 0.4) : 0));
      pn.lbl.style.transform = `translateX(${(pn.L.side === 'left' ? -1 : 0) * 100}%) scale(${0.85 + 0.15 * ease.back(lv)})`;
      const ph = ((t - (pn.p.in ?? 0)) % 1.6) / 1.6;
      pn.pulse.style.transform = `scale(${1 + ph * 2.6})`; pn.pulse.style.opacity = 1 - ph;
    }

    for (const { d, w } of dbgTracks) { const sp = project(w); d.style.left = sp.x + 'px'; d.style.top = sp.y + 'px'; d.style.display = sp.front ? '' : 'none'; }
    cards.seek(t);
    renderer.render(scene, camera);
    if (dbg) dbg.textContent = `t ${t.toFixed(2)}s  ${camInfo}`;
  }

  window.flyover.seek = seek;
  window.flyover.scene = scene; window.flyover.camera = camera;
  window.flyover.info = { duration, mode: isES ? 'earthstudio' : 'terrain', zoom: terrain?.zoom };
  await seek(0);
  window.flyover.ready = true;
}

main().catch((e) => { console.error(e); window.flyover.error = String(e && e.stack || e); });
