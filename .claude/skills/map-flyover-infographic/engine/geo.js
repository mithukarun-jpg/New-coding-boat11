// Geo helpers: Web Mercator tile math and a local, metric scene frame.
// Scene frame: origin at the map centre, +x = east, +y = up, -z = north. Units: metres.
const R = 6378137;
const D2R = Math.PI / 180;

export function lonToTileX(lon, z) { return ((lon + 180) / 360) * 2 ** z; }
export function latToTileY(lat, z) {
  const r = lat * D2R;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z;
}
export function mercX(lon) { return R * lon * D2R; }
export function mercY(lat) { return R * Math.log(Math.tan(Math.PI / 4 + (lat * D2R) / 2)); }

export class LocalFrame {
  constructor(lat0, lon0) {
    this.lat0 = lat0; this.lon0 = lon0;
    this.k = Math.cos(lat0 * D2R); // Mercator scale correction -> true metres near the centre
    this.mx0 = mercX(lon0); this.my0 = mercY(lat0);
  }
  // lon/lat -> scene x,z (metres)
  xz(lat, lon) { return [(mercX(lon) - this.mx0) * this.k, -(mercY(lat) - this.my0) * this.k]; }
  // global pixel (at zoom z, 256px tiles) -> scene x,z
  pixelXZ(px, py, z) {
    const n = 256 * 2 ** z;
    const mx = R * ((2 * Math.PI * px) / n - Math.PI);
    const my = R * (Math.PI - (2 * Math.PI * py) / n);
    return [(mx - this.mx0) * this.k, -(my - this.my0) * this.k];
  }
}

// WGS84 geodetic -> ECEF (used by the Earth Studio tracking path)
export function geodeticToEcef(lat, lon, alt = 0) {
  const a = 6378137, e2 = 6.69437999014e-3;
  const sl = Math.sin(lat * D2R), cl = Math.cos(lat * D2R);
  const N = a / Math.sqrt(1 - e2 * sl * sl);
  return [(N + alt) * cl * Math.cos(lon * D2R), (N + alt) * cl * Math.sin(lon * D2R), (N * (1 - e2) + alt) * sl];
}

export const deg = D2R;
