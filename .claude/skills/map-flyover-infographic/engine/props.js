// Low-poly 3D props built in code (1 unit tall, origin at the base centre, facing -z),
// plus a GLB loader for models made in Blender or taken from free asset sites.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.75, ...extra });
const add = (g, geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz);
  g.add(mesh); return mesh;
};

const BUILDERS = {
  pin({ color = '#e8443a' }) {
    const g = new THREE.Group();
    add(g, new THREE.ConeGeometry(0.22, 0.6, 8), mat(color), 0, 0.3, 0, Math.PI);
    add(g, new THREE.SphereGeometry(0.3, 10, 8), mat(color), 0, 0.72, 0);
    add(g, new THREE.SphereGeometry(0.12, 8, 6), mat('#ffffff'), 0, 0.74, -0.24);
    return g;
  },

  stage({ color = '#2b2f3a', accent = '#ffcc33', screen = '#7fd3ff' }) {
    // ~1 unit tall; the deck is 1.6 wide x 1 deep
    const g = new THREE.Group();
    add(g, new THREE.BoxGeometry(1.6, 0.18, 1), mat(color), 0, 0.09, 0);
    add(g, new THREE.BoxGeometry(1.5, 0.04, 0.9), mat('#3d4352'), 0, 0.2, 0);
    add(g, new THREE.BoxGeometry(0.6, 0.06, 0.25), mat('#3d4352'), 0, 0.03, -0.62); // steps
    for (const x of [-0.74, 0.74]) {
      add(g, new THREE.BoxGeometry(0.06, 0.8, 0.06), mat('#9aa0ab', { metalness: 0.5 }), x, 0.58, 0.4);
      add(g, new THREE.BoxGeometry(0.18, 0.34, 0.16), mat('#1b1d23'), x * 0.92, 0.39, -0.3); // speakers
    }
    add(g, new THREE.BoxGeometry(1.54, 0.06, 0.06), mat('#9aa0ab', { metalness: 0.5 }), 0, 0.98, 0.4); // truss
    add(g, new THREE.BoxGeometry(1.1, 0.52, 0.03), mat(screen, { emissive: screen, emissiveIntensity: 0.55 }), 0, 0.56, 0.44);
    for (let i = 0; i < 5; i++) // lights on the truss
      add(g, new THREE.SphereGeometry(0.035, 6, 4), mat(accent, { emissive: accent, emissiveIntensity: 1 }), -0.6 + i * 0.3, 0.93, 0.36);
    return g;
  },

  santa({ suit = '#d22b2b', trim = '#ffffff', skin = '#f2c6a0' }) {
    const g = new THREE.Group();
    add(g, new THREE.CylinderGeometry(0.06, 0.07, 0.18, 6), mat('#222'), -0.08, 0.09, 0); // boots/legs
    add(g, new THREE.CylinderGeometry(0.06, 0.07, 0.18, 6), mat('#222'), 0.08, 0.09, 0);
    add(g, new THREE.CylinderGeometry(0.2, 0.26, 0.42, 8), mat(suit), 0, 0.38, 0); // body
    add(g, new THREE.CylinderGeometry(0.205, 0.205, 0.06, 8), mat('#1d1d1d'), 0, 0.33, 0); // belt
    add(g, new THREE.BoxGeometry(0.08, 0.07, 0.02), mat('#f1c232', { metalness: 0.6 }), 0, 0.33, -0.21);
    add(g, new THREE.CylinderGeometry(0.06, 0.05, 0.3, 6), mat(suit), -0.25, 0.48, 0, 0, 0, 0.5); // arms
    add(g, new THREE.CylinderGeometry(0.06, 0.05, 0.3, 6), mat(suit), 0.27, 0.6, 0, 0, 0, -2.2); // waving
    add(g, new THREE.SphereGeometry(0.05, 6, 4), mat(trim), 0.38, 0.74, 0);
    add(g, new THREE.SphereGeometry(0.14, 10, 8), mat(skin), 0, 0.7, 0); // head
    add(g, new THREE.ConeGeometry(0.13, 0.2, 8), mat(trim), 0, 0.6, -0.06, Math.PI + 0.35); // beard
    add(g, new THREE.CylinderGeometry(0.15, 0.15, 0.05, 10), mat(trim), 0, 0.8, 0); // hat brim
    add(g, new THREE.ConeGeometry(0.13, 0.24, 8), mat(suit), 0.03, 0.93, 0, 0, 0, -0.3);
    add(g, new THREE.SphereGeometry(0.04, 6, 4), mat(trim), 0.1, 1.03, 0);
    return g;
  },

  flag({ colors = ['#e8443a', '#ffffff', '#2f6fd6'], pole = '#c9ccd2' }) {
    const g = new THREE.Group();
    add(g, new THREE.CylinderGeometry(0.015, 0.02, 1, 6), mat(pole, { metalness: 0.6 }), 0, 0.5, 0);
    add(g, new THREE.SphereGeometry(0.03, 6, 4), mat('#f1c232', { metalness: 0.6 }), 0, 1.01, 0);
    // cloth: horizontal stripes painted onto a canvas texture, vertices waved per frame
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const x = c.getContext('2d');
    colors.forEach((col, i) => { x.fillStyle = col; x.fillRect(0, (i * 64) / colors.length, 64, 64 / colors.length + 1); });
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.PlaneGeometry(0.5, 0.32, 12, 2);
    geo.translate(0.25, 0, 0);
    const cloth = add(g, geo, new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.9 }), 0.015, 0.82, 0);
    const base = geo.attributes.position.array.slice();
    g.userData.tick = (t) => {
      const p = geo.attributes.position.array;
      for (let i = 0; i < p.length; i += 3) {
        const u = base[i] / 0.5;
        p[i + 2] = base[i + 2] + Math.sin(t * 5 - u * 6) * 0.05 * u;
        p[i + 1] = base[i + 1] - u * u * 0.03;
      }
      geo.attributes.position.needsUpdate = true; geo.computeVertexNormals();
    };
    cloth.castShadow = false;
    return g;
  },

  tree({ color = '#1f7a3d', star = '#ffd23f', baubles = ['#e8443a', '#ffd23f', '#5ab0ff'] }) {
    const g = new THREE.Group();
    add(g, new THREE.CylinderGeometry(0.05, 0.06, 0.14, 6), mat('#6b4423'), 0, 0.07, 0);
    [[0.36, 0.38, 0.3], [0.29, 0.32, 0.52], [0.2, 0.28, 0.72]].forEach(([r, h, y]) =>
      add(g, new THREE.ConeGeometry(r, h, 8), mat(color), 0, y, 0));
    add(g, new THREE.OctahedronGeometry(0.06), mat(star, { emissive: star, emissiveIntensity: 0.8 }), 0, 0.92, 0);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, y = 0.22 + (i % 3) * 0.2, r = 0.3 - (i % 3) * 0.08;
      add(g, new THREE.SphereGeometry(0.03, 6, 4), mat(baubles[i % baubles.length], { emissive: baubles[i % baubles.length], emissiveIntensity: 0.4 }),
        Math.cos(a) * r, y, Math.sin(a) * r);
    }
    return g;
  },

  gift({ color = '#e8443a', ribbon = '#ffd23f' }) {
    const g = new THREE.Group();
    add(g, new THREE.BoxGeometry(0.8, 0.7, 0.8), mat(color), 0, 0.35, 0);
    add(g, new THREE.BoxGeometry(0.84, 0.12, 0.84), mat(color), 0, 0.74, 0);
    add(g, new THREE.BoxGeometry(0.14, 0.82, 0.86), mat(ribbon), 0, 0.41, 0);
    add(g, new THREE.BoxGeometry(0.86, 0.82, 0.14), mat(ribbon), 0, 0.41, 0);
    add(g, new THREE.TorusGeometry(0.12, 0.04, 6, 10), mat(ribbon), -0.1, 0.88, 0, 0, 0.6, 0.6);
    add(g, new THREE.TorusGeometry(0.12, 0.04, 6, 10), mat(ribbon), 0.1, 0.88, 0, 0, -0.6, -0.6);
    return g;
  },

  star({ color = '#ffd23f' }) {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.2 : 0.5, a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const g = new THREE.Group();
    add(g, new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false }), mat(color, { emissive: color, emissiveIntensity: 0.6 }), 0, 0.5, -0.06);
    return g;
  },

  tower({ color = '#d9dde3', accent = '#e8443a' }) {
    const g = new THREE.Group();
    add(g, new THREE.CylinderGeometry(0.06, 0.16, 0.85, 6), mat(color), 0, 0.425, 0);
    add(g, new THREE.CylinderGeometry(0.14, 0.12, 0.08, 8), mat(accent), 0, 0.82, 0);
    add(g, new THREE.CylinderGeometry(0.008, 0.008, 0.16, 4), mat('#888'), 0, 0.94, 0);
    return g;
  },

  balloon({ color = '#ff8a3d' }) {
    const g = new THREE.Group();
    add(g, new THREE.SphereGeometry(0.3, 12, 10), mat(color), 0, 0.68, 0).scale.set(1, 1.15, 1);
    add(g, new THREE.ConeGeometry(0.17, 0.2, 10), mat(color), 0, 0.33, 0, Math.PI);
    add(g, new THREE.BoxGeometry(0.12, 0.09, 0.12), mat('#7a5230'), 0, 0.05, 0);
    return g;
  },
};

const gltfCache = new Map();
export async function buildProp(cfg, projectBase) {
  let obj;
  if (cfg.type === 'glb' || cfg.type === 'gltf') {
    const url = projectBase + cfg.src;
    if (!gltfCache.has(url)) gltfCache.set(url, new GLTFLoader().loadAsync(url));
    const gltf = await gltfCache.get(url);
    obj = gltf.scene.clone(true);
    // normalise: base at y=0, 1 unit tall, centred
    const box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const inner = new THREE.Group();
    obj.position.sub(new THREE.Vector3(c.x, box.min.y, c.z));
    inner.add(obj); inner.scale.setScalar(1 / (size.y || 1));
    obj = new THREE.Group(); obj.add(inner);
  } else {
    const b = BUILDERS[cfg.type];
    if (!b) throw new Error(`unknown prop type "${cfg.type}" (built-ins: ${Object.keys(BUILDERS).join(', ')}, glb)`);
    obj = b(cfg.options || {});
  }
  return obj;
}

export const PROP_TYPES = Object.keys(BUILDERS);
