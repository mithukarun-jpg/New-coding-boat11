// Real-elevation terrain from open Terrarium tiles (AWS Open Data, no key),
// textured either with a stylised hypsometric + hillshade palette (default, no key)
// or with any XYZ imagery tile URL the user supplies.
import * as THREE from 'three';
import { lonToTileX, latToTileY } from './geo.js';

const TERRARIUM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

const tileUrl = (tpl, z, x, y) =>
  '/tile?url=' + encodeURIComponent(tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y).replace('{-y}', 2 ** z - 1 - y));

async function loadImage(src) {
  const r = await fetch(src);
  if (!r.ok) throw new Error(`tile ${r.status}: ${decodeURIComponent(src)}`);
  return createImageBitmap(await r.blob());
}

const PALETTES = {
  // [elevation m, colour]; interpolated. Calm, infographic-friendly greens/tans.
  natural: [[0, '#9cbf86'], [60, '#a7c38e'], [250, '#bfc99a'], [700, '#cdbf98'], [1400, '#ad9a82'], [2200, '#e8e4dc'], [4000, '#ffffff']],
  dusk: [[0, '#2e4a4f'], [80, '#3b5b55'], [400, '#56705e'], [1000, '#7c7d6a'], [2000, '#a39c8f'], [4000, '#d9d6d0']],
  snow: [[0, '#dfe7ea'], [500, '#eef2f3'], [4000, '#ffffff']],
};

function lerpColor(stops, h) {
  if (h <= stops[0][0]) return new THREE.Color(stops[0][1]);
  for (let i = 1; i < stops.length; i++) {
    if (h <= stops[i][0]) {
      const [h0, c0] = stops[i - 1], [h1, c1] = stops[i];
      return new THREE.Color(c0).lerp(new THREE.Color(c1), (h - h0) / (h1 - h0));
    }
  }
  return new THREE.Color(stops[stops.length - 1][1]);
}

export async function buildTerrain(mapCfg, frame) {
  const b = mapCfg.bounds; // {west,south,east,north}
  let z = mapCfg.zoom ?? 11;
  const tiles = () => {
    const x0 = Math.floor(lonToTileX(b.west, z)), x1 = Math.floor(lonToTileX(b.east, z));
    const y0 = Math.floor(latToTileY(b.north, z)), y1 = Math.floor(latToTileY(b.south, z));
    return { x0, x1, y0, y1, nx: x1 - x0 + 1, ny: y1 - y0 + 1 };
  };
  let T = tiles();
  while (T.nx * T.ny > 64 && z > 3) { z--; T = tiles(); }
  const { x0, y0, nx, ny } = T;
  const Wp = nx * 256, Hp = ny * 256;

  // --- heights
  const canvas = new OffscreenCanvas(Wp, Hp);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const jobs = [];
  for (let ty = 0; ty < ny; ty++) for (let tx = 0; tx < nx; tx++)
    jobs.push(loadImage(tileUrl(TERRARIUM, z, x0 + tx, y0 + ty)).then((img) => ctx.drawImage(img, tx * 256, ty * 256)));
  await Promise.all(jobs);
  const px = ctx.getImageData(0, 0, Wp, Hp).data;
  const heights = new Float32Array(Wp * Hp);
  for (let i = 0; i < Wp * Hp; i++) heights[i] = px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768;

  // optional box-blur smoothing of heights (SRTM has canopy/building noise)
  const blur = (arr, passes) => {
    const tmp = new Float32Array(arr.length);
    for (let p = 0; p < passes; p++) {
      for (let y = 0; y < Hp; y++) for (let x = 0; x < Wp; x++) {
        let s = 0, n = 0;
        for (let k = -1; k <= 1; k++) { const xx = x + k; if (xx >= 0 && xx < Wp) { s += arr[y * Wp + xx]; n++; } }
        tmp[y * Wp + x] = s / n;
      }
      for (let y = 0; y < Hp; y++) for (let x = 0; x < Wp; x++) {
        let s = 0, n = 0;
        for (let k = -1; k <= 1; k++) { const yy = y + k; if (yy >= 0 && yy < Hp) { s += tmp[yy * Wp + x]; n++; } }
        arr[y * Wp + x] = s / n;
      }
    }
  };
  // water = at or below sea level in the raw data (Terrarium stores open water as 0 or bathymetry)
  const seaLevel = mapCfg.seaLevel ?? 0;
  const waterMask = new Float32Array(Wp * Hp);
  for (let i = 0; i < Wp * Hp; i++) waterMask[i] = heights[i] <= seaLevel ? 1 : 0;
  blur(waterMask, 2);
  blur(heights, mapCfg.smooth ?? 1);

  const exag = mapCfg.exaggeration ?? 1.5;
  const seaClamp = (h) => Math.max(h, 0);
  const H = (x, y) => heights[Math.min(Hp - 1, Math.max(0, y)) * Wp + Math.min(Wp - 1, Math.max(0, x))];

  // --- mesh (≤ ~400x400 verts)
  const step = Math.max(1, Math.ceil(Math.max(Wp, Hp) / 400));
  const cols = Math.floor((Wp - 1) / step) + 1, rows = Math.floor((Hp - 1) / step) + 1;
  const pos = new Float32Array(cols * rows * 3), uv = new Float32Array(cols * rows * 2);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const gx = c * step, gy = r * step, i = r * cols + c;
    const [x, zz] = frame.pixelXZ(x0 * 256 + gx + 0.5, y0 * 256 + gy + 0.5, z);
    pos[i * 3] = x; pos[i * 3 + 1] = seaClamp(H(gx, gy)) * exag; pos[i * 3 + 2] = zz;
    uv[i * 2] = (gx + 0.5) / Wp; uv[i * 2 + 1] = 1 - (gy + 0.5) / Hp;
  }
  const idx = [];
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
    const a = r * cols + c, b2 = a + 1, d = a + cols, e = d + 1;
    idx.push(a, d, b2, b2, d, e);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  // --- texture
  let texCanvas;
  const style = mapCfg.style || 'stylized';
  if (style === 'imagery' && mapCfg.imagery?.url) {
    const zi = z + (mapCfg.imagery.zoomOffset ?? 1);
    const f = 2 ** (zi - z), tw = Math.min(8192, Wp * f), th = Math.min(8192, Hp * f), s = tw / (Wp * f);
    texCanvas = new OffscreenCanvas(tw, th);
    const tc = texCanvas.getContext('2d');
    const jobs2 = [];
    for (let ty = 0; ty < ny * f; ty++) for (let tx = 0; tx < nx * f; tx++)
      jobs2.push(loadImage(tileUrl(mapCfg.imagery.url, zi, x0 * f + tx, y0 * f + ty))
        .then((img) => tc.drawImage(img, tx * 256 * s, ty * 256 * s, 256 * s, 256 * s)));
    await Promise.all(jobs2);
  } else {
    const pal = PALETTES[mapCfg.palette || 'natural'] || PALETTES.natural;
    const water = new THREE.Color(mapCfg.waterColor || '#8cc4dc'), deep = new THREE.Color(mapCfg.deepWaterColor || '#6aa9c9');
    texCanvas = new OffscreenCanvas(Wp, Hp);
    const tc = texCanvas.getContext('2d');
    const out = tc.createImageData(Wp, Hp);
    const mPerPx = (40075016 * Math.cos(frame.lat0 * Math.PI / 180)) / (256 * 2 ** z);
    const sun = new THREE.Vector3(-1, 1.4, -1).normalize(); // NW light, cartographic convention
    const contour = mapCfg.contours ?? 0; // metres between contour lines, 0 = off
    for (let y = 0; y < Hp; y++) for (let x = 0; x < Wp; x++) {
      const h = heights[y * Wp + x];
      let col;
      const wm = waterMask[y * Wp + x];
      const waterCol = mapCfg.bathymetry ? deep.clone().lerp(water, Math.min(1, Math.max(0, 1 + h / 60))) : water.clone();
      if (wm >= 0.999) {
        col = waterCol;
      } else {
        const dx = (seaClamp(H(x + 1, y)) - seaClamp(H(x - 1, y))) * exag * 1.5;
        const dy = (seaClamp(H(x, y + 1)) - seaClamp(H(x, y - 1))) * exag * 1.5;
        const n = new THREE.Vector3(-dx, 2 * mPerPx, dy).normalize();
        const shade = 0.78 + 0.32 * Math.max(0, n.dot(sun));
        col = lerpColor(pal, h).multiplyScalar(shade);
        if (contour > 0 && Math.floor(h / contour) !== Math.floor(seaClamp(H(x + 1, y)) / contour)) col.multiplyScalar(0.88);
        if (wm > 0) col.lerp(waterCol, Math.min(1, wm * 1.4));
      }
      col.convertLinearToSRGB(); // THREE.Color works in linear; the canvas wants sRGB bytes
      const o = (y * Wp + x) * 4;
      out.data[o] = Math.min(255, col.r * 255); out.data[o + 1] = Math.min(255, col.g * 255);
      out.data[o + 2] = Math.min(255, col.b * 255); out.data[o + 3] = 255;
    }
    tc.putImageData(out, 0, 0);
  }
  const tex = new THREE.CanvasTexture(texCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mat = new THREE.MeshLambertMaterial({ map: tex });
  const mesh = new THREE.Mesh(geo, mat);

  // --- ground sampler (true metres, before exaggeration)
  const heightAt = (lat, lon) => {
    const gx = lonToTileX(lon, z) * 256 - x0 * 256 - 0.5, gy = latToTileY(lat, z) * 256 - y0 * 256 - 0.5;
    const ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy;
    const h = (H(ix, iy) * (1 - fx) + H(ix + 1, iy) * fx) * (1 - fy) + (H(ix, iy + 1) * (1 - fx) + H(ix + 1, iy + 1) * fx) * fy;
    return seaClamp(h);
  };

  const [ax, az] = frame.pixelXZ(x0 * 256, y0 * 256, z), [bx, bz] = frame.pixelXZ((x0 + nx) * 256, (y0 + ny) * 256, z);
  return { mesh, heightAt, exag, zoom: z, extent: { minX: ax, maxX: bx, minZ: az, maxZ: bz } };
}
