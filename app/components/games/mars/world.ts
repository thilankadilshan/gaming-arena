import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pbr, emissiveTex } from './textures';

// ---------- noise ----------
function hash(x: number, y: number) {
  let h = x * 374761393 + y * 668265263;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x: number, y: number, oct = 5) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, y * f); f *= 2.03; a *= 0.5; }
  return s;
}

export const ARENA_R = 115;
export const WORLD = 520;

const CRATERS = [
  { x: 38, z: -30, r: 11, d: 3.2 },
  { x: -52, z: 22, r: 15, d: 4 },
  { x: 20, z: 58, r: 8, d: 2.2 },
  { x: -18, z: -70, r: 10, d: 3 },
  { x: 75, z: 35, r: 9, d: 2.5 },
];

export function heightAt(x: number, z: number) {
  const r = Math.hypot(x, z);
  let h = (fbm(x * 0.012 + 3.1, z * 0.012 - 7.4) - 0.5) * 9 + (fbm(x * 0.05, z * 0.05) - 0.5) * 1.6;
  const flat = r < 14 ? 0.15 : r < ARENA_R ? 0.45 : 1;
  h *= flat;
  for (const c of CRATERS) {
    const d = Math.hypot(x - c.x, z - c.z) / c.r;
    if (d < 1) h -= c.d * (1 - d * d);
    h += c.d * 0.45 * Math.exp(-Math.pow((d - 1) / 0.25, 2));
  }
  if (r > ARENA_R + 20) {
    const t = r - ARENA_R - 20;
    h += t * 0.35 * (0.4 + fbm(x * 0.02, z * 0.02) * 1.4) + Math.pow(Math.max(0, t - 40), 1.25) * 0.25;
  }
  return h;
}

export type Collider = { x: number; z: number; r: number };

export interface World {
  scene: THREE.Scene;
  colliders: Collider[];
  solids: THREE.Object3D[]; // meshes bullets can hit
  portals: { pos: THREE.Vector3; ring: THREE.Mesh; disc: THREE.Mesh }[];
  sun: THREE.DirectionalLight;
  dust: THREE.Points;
  animated: ((t: number) => void)[];
  spawn: THREE.Vector3;
  /** sky-only scene, rendered once into a PMREM environment map for reflections */
  envScene: THREE.Scene;
}

/** Merge a static group's meshes into one mesh per material, to keep draw calls low. */
function bake(group: THREE.Group, keep: THREE.Object3D[] = []) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const drop: THREE.Mesh[] = [];
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material) || keep.includes(m)) return;
    if (keep.some((k) => { let p: THREE.Object3D | null = m.parent; while (p) { if (p === k) return true; p = p.parent; } return false; })) return;
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) { g = g.clone(); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); }
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    const list = byMat.get(m.material as THREE.Material) || [];
    list.push(g); byMat.set(m.material as THREE.Material, list); drop.push(m);
  });
  for (const m of drop) { m.parent?.remove(m); m.geometry.dispose(); }
  byMat.forEach((list, mat) => { const merged = mergeGeometries(list, false); if (merged) group.add(new THREE.Mesh(merged, mat)); list.forEach((g) => g.dispose()); });
  // remove now-empty helper groups
  const empties: THREE.Object3D[] = [];
  group.traverse((o) => { if (o !== group && !(o as THREE.Mesh).isMesh && o.children.length === 0) empties.push(o); });
  empties.forEach((o) => o.parent?.remove(o));
  return group;
}

export function buildWorld(lowSpec: boolean): World {
  const scene = new THREE.Scene();
  const colliders: Collider[] = [];
  const solids: THREE.Object3D[] = [];
  const animated: ((t: number) => void)[] = [];
  const portals: World['portals'] = [];

  const FOG = new THREE.Color('#c98456');
  scene.fog = new THREE.FogExp2(FOG, 0.0085);
  scene.background = FOG;

  // ---------- sky dome ----------
  const sunDir = new THREE.Vector3(-0.55, 0.32, -0.77).normalize();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(900, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { sunDir: { value: sunDir } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        varying vec3 vDir; uniform vec3 sunDir;
        void main(){
          float h = clamp(vDir.y, -0.2, 1.0);
          vec3 horizon = vec3(0.86, 0.56, 0.38);
          vec3 zenith = vec3(0.36, 0.20, 0.17);
          vec3 col = mix(horizon, zenith, pow(max(h, 0.0), 0.55));
          float s = max(dot(normalize(vDir), sunDir), 0.0);
          col += vec3(0.55, 0.62, 0.75) * pow(s, 24.0) * 0.9;   // martian blue sun halo
          col += vec3(1.0, 0.95, 0.85) * pow(s, 900.0) * 3.0;  // sun disc
          col += vec3(1.0, 0.75, 0.5) * pow(s, 4.0) * 0.18;
          gl_FragColor = vec4(col, 1.0);
        }`,
    }),
  );
  scene.add(sky);
  const envScene = new THREE.Scene();
  envScene.add(sky.clone());
  { // bright sun blob so metal gets a proper highlight
    const sb = new THREE.Mesh(new THREE.SphereGeometry(60, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff1dc').multiplyScalar(6) }));
    sb.position.copy(sunDir).multiplyScalar(700); envScene.add(sb);
    const gr = new THREE.Mesh(new THREE.CircleGeometry(880, 32), new THREE.MeshBasicMaterial({ color: '#6e2c16' }));
    gr.rotation.x = -Math.PI / 2; gr.position.y = -40; envScene.add(gr);
  }
  // moons + earth
  const moonMat = new THREE.MeshBasicMaterial({ color: '#c9b8a6', fog: false });
  const phobos = new THREE.Mesh(new THREE.SphereGeometry(9, 16, 12), moonMat);
  phobos.position.set(300, 420, 520); scene.add(phobos);
  const deimos = new THREE.Mesh(new THREE.SphereGeometry(4, 12, 8), moonMat);
  deimos.position.set(-420, 380, 480); scene.add(deimos);
  const earth = new THREE.Mesh(new THREE.SphereGeometry(2.2, 12, 8), new THREE.MeshBasicMaterial({ color: '#7fb6ff', fog: false }));
  earth.position.set(150, 520, -560); scene.add(earth);

  // ---------- lights ----------
  scene.add(new THREE.HemisphereLight('#ffd9b8', '#5a2614', 0.45));
  const sun = new THREE.DirectionalLight('#ffd7a8', 2.6);
  sun.position.copy(sunDir).multiplyScalar(120);
  sun.castShadow = true;
  sun.shadow.mapSize.set(lowSpec ? 1024 : 2048, lowSpec ? 1024 : 2048);
  const sc = sun.shadow.camera;
  sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 1; sc.far = 300;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(sun); scene.add(sun.target);

  // ---------- terrain ----------
  const seg = lowSpec ? 180 : 256;
  const geo = new THREE.PlaneGeometry(WORLD, WORLD, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  // vertex colours are now only a macro tint around white; the baked ground texture carries the detail
  const cLow = new THREE.Color('#9a6a5a'), cMid = new THREE.Color('#e6c4b4'), cHigh = new THREE.Color('#fff2e4'), cDust = new THREE.Color('#f2c8a8');
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    const n = fbm(x * 0.08, z * 0.08, 3);
    const t = THREE.MathUtils.clamp((h + 4) / 14, 0, 1);
    tmp.copy(cLow).lerp(cMid, Math.min(1, t * 1.6)).lerp(cHigh, Math.max(0, t - 0.5));
    tmp.lerp(cDust, n * 0.5);
    const dark = fbm(x * 0.03 + 9, z * 0.03, 3);
    tmp.multiplyScalar(0.78 + dark * 0.4);
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  { // planar UVs in metres -> one texture tile per 5 m
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 5, pos.getZ(i) / 5);
  }
  const groundTex = pbr('mars_ground', 1, 1);
  const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, envMapIntensity: 0.6, ...groundTex });
  terrainMat.metalnessMap = null; terrainMat.normalScale.set(1.4, 1.4); terrainMat.aoMapIntensity = 0.8;
  // break up tiling: blend in the same texture at a second, rotated scale far from the camera
  terrainMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
      #ifdef USE_MAP
        vec4 tA = texture2D( map, vMapUv );
        vec2 uvB = mat2(0.8, -0.6, 0.6, 0.8) * vMapUv * 0.23;
        vec4 tB = texture2D( map, uvB );
        float far = smoothstep(8.0, 45.0, vViewPosition.z);
        vec4 sampledDiffuseColor = mix(tA, mix(tA, tB, 0.5) * vec4(1.05, 1.0, 0.98, 1.0), far);
        diffuseColor *= sampledDiffuseColor;
      #endif`);
  };
  const terrain = new THREE.Mesh(geo, terrainMat);
  terrain.receiveShadow = true;
  scene.add(terrain);

  const place = (o: THREE.Object3D, x: number, z: number, sink = 0) => { o.position.set(x, heightAt(x, z) - sink, z); scene.add(o); return o; };
  const shadowed = (o: THREE.Object3D) => { o.traverse((m) => { if ((m as THREE.Mesh).isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; };

  // ---------- rocks ----------
  // a few hand-shaped rock variants: noise-displaced, with flat-ish fractured faces and a sunk base
  const makeRock = (detail: number, seed: number) => {
    const g = new THREE.IcosahedronGeometry(1, detail);
    const p = g.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    const planes = Array.from({ length: 5 }, (_, k) => new THREE.Vector3(Math.sin(seed * 3.1 + k * 2.4), Math.cos(seed * 1.7 + k * 1.3) * 0.6, Math.cos(seed * 2.3 + k * 2.4)).normalize());
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      let r = 0.82 + (fbm(v.x * 1.6 + seed * 7, v.z * 1.6 + v.y * 1.3 - seed, 4) - 0.5) * 0.55 + (fbm(v.x * 6 + seed, v.y * 6 - v.z * 3, 2) - 0.5) * 0.08;
      for (const pl of planes) { const d = v.dot(pl); if (d > 0.62) r = Math.min(r, 0.62 / Math.max(d, 0.0001) * 0.98); } // cleaved faces
      v.multiplyScalar(r);
      if (v.y < -0.25) v.y = -0.25 + (v.y + 0.25) * 0.3;
      p.setXYZ(i, v.x * 1.1, v.y * 0.72, v.z);
    }
    g.computeVertexNormals();
    // box-projected UVs (rocks are small, seams hide under the strong normal map)
    const uv = g.attributes.uv as THREE.BufferAttribute; const n = g.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
      const [a, b] = ay > ax && ay > az ? [p.getX(i), p.getZ(i)] : ax > az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)];
      uv.setXY(i, a * 0.9, b * 0.9);
    }
    return g;
  };
  const rockMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, metalness: 0, ...pbr('rock', 1, 1) });
  rockMat.metalnessMap = null; rockMat.normalScale.set(1.6, 1.6);
  const ROCKS = lowSpec ? 260 : 420;
  const variants = [0, 1, 2].map((k) => {
    const big = new THREE.InstancedMesh(makeRock(lowSpec ? 2 : 3, k + 1), rockMat, 40);
    const small = new THREE.InstancedMesh(makeRock(2, k + 11), rockMat, Math.ceil(ROCKS / 3));
    for (const im of [big, small]) { im.castShadow = true; im.receiveShadow = true; im.count = 0; scene.add(im); }
    return { big, small };
  });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3();
  let ri = 0;
  for (let k = 0; k < ROCKS * 3 && ri < ROCKS; k++) {
    const a = Math.random() * Math.PI * 2, r = 12 + Math.pow(Math.random(), 0.7) * 200;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.hypot(x, z - 6) < 16 || Math.hypot(x, z - 27) < 5) continue;
    const s = Math.random() < 0.12 ? 1.6 + Math.random() * 2.2 : 0.25 + Math.random() * 0.9;
    q.setFromEuler(new THREE.Euler((Math.random() - 0.5) * 0.5, Math.random() * 6, (Math.random() - 0.5) * 0.5));
    sv.set(s * (0.8 + Math.random() * 0.6), s, s * (0.8 + Math.random() * 0.6));
    m4.compose(new THREE.Vector3(x, heightAt(x, z) + s * 0.12, z), q, sv);
    const vset = variants[ri % 3]; const im = s > 1.4 ? vset.big : vset.small;
    if (im.count >= im.instanceMatrix.count) continue;
    im.setMatrixAt(im.count++, m4); ri++;
    if (s > 1.4 && r < ARENA_R + 10) colliders.push({ x, z, r: s * 0.95 });
  }
  variants.forEach((v) => { v.big.instanceMatrix.needsUpdate = true; v.small.instanceMatrix.needsUpdate = true; });

  // ---------- human base: "Ares Outpost" ----------
  const hullMat = (rx: number, ry: number) => {
    const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, metalness: 1, envMapIntensity: 0.8, ...pbr('hull', rx, ry) });
    m.normalScale.set(1.2, 1.2); return m;
  };
  const white = hullMat(1, 1);
  const orange = new THREE.MeshStandardMaterial({ color: '#e8642a', roughness: 0.55, metalness: 0.1, ...pbr('hull', 2, 1, { orm: false }) });
  orange.map = null;
  const darkMetal = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, metalness: 1, ...pbr('steel', 2, 2) });
  const alu = new THREE.MeshStandardMaterial({ color: '#b9bcc2', roughness: 0.35, metalness: 0.9 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#bfe4ff', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.28, clearcoat: 1, envMapIntensity: 1.5 });
  const winGlow = new THREE.MeshStandardMaterial({ color: '#ffd59a', emissive: '#ffb45a', emissiveIntensity: 1.6, roughness: 0.15 });
  const solarTex = (() => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d')!;
    x.fillStyle = '#c8ccd2'; x.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 16; i++) for (let j = 0; j < 8; j++) {
      const g = x.createLinearGradient(i * 16, j * 16, i * 16 + 16, j * 16 + 16);
      g.addColorStop(0, '#16224a'); g.addColorStop(1, '#0c1533');
      x.fillStyle = g; x.fillRect(i * 16 + 1, j * 16 + 1, 14, 14);
      x.strokeStyle = 'rgba(160,180,220,0.25)'; x.lineWidth = 0.5;
      for (let k = 1; k < 4; k++) { x.beginPath(); x.moveTo(i * 16 + 1 + k * 3.5, j * 16 + 1); x.lineTo(i * 16 + 1 + k * 3.5, j * 16 + 15); x.stroke(); }
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  })();
  const solar = new THREE.MeshStandardMaterial({ map: solarTex, roughness: 0.18, metalness: 0.5, envMapIntensity: 1.4 });

  const tube = (r: number, len: number, mat: THREE.Material, seg = 16) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat);

  const habitat = (x: number, z: number, rot: number, len = 12) => {
    const g = new THREE.Group();
    const R = 2.6, Y = 2.7;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(R, R, len, 48, 1, true), hullMat((2 * Math.PI * R) / 4, len / 4));
    body.rotation.z = Math.PI / 2; body.position.y = Y; g.add(body);
    for (const sx of [-len / 2, len / 2]) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), hullMat(4, 1));
      cap.rotation.z = sx > 0 ? -Math.PI / 2 : Math.PI / 2; cap.position.set(sx, Y, 0); cap.scale.set(1, 0.55, 1); g.add(cap);
    }
    // structural frames
    for (let k = -len / 2 + 0.6; k <= len / 2 - 0.5; k += len / 4) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(R + 0.04, 0.11, 10, 64), darkMetal);
      ring.rotation.y = Math.PI / 2; ring.position.set(k, Y, 0); g.add(ring);
    }
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.02, R + 0.02, 0.45, 48, 1, true), orange);
    stripe.rotation.z = Math.PI / 2; stripe.position.set(len * 0.25, Y, 0); g.add(stripe);
    // airlock module on one end
    const al = new THREE.Group(); al.position.set(len / 2 + R * 0.55 - 0.2, Y - 0.6, 0);
    const alBody = new THREE.Mesh(new RoundedBoxGeometry(1.6, 2.4, 2.0, 4, 0.25), hullMat(0.5, 0.6)); al.add(alBody);
    const door = new THREE.Mesh(new RoundedBoxGeometry(0.12, 1.9, 1.1, 3, 0.05), darkMetal); door.position.set(0.8, -0.1, 0); al.add(door);
    const doorFrame = new THREE.Mesh(new RoundedBoxGeometry(0.08, 2.1, 1.35, 3, 0.04), orange); doorFrame.position.set(0.79, -0.1, 0); al.add(doorFrame);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshStandardMaterial({ color: '#7dffb0', emissive: '#40ff90', emissiveIntensity: 3 }));
    lamp.position.set(0.85, 1.05, 0); al.add(lamp);
    const step = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.18, 1.4, 2, 0.04), darkMetal); step.position.set(1.2, -1.15, 0); al.add(step);
    g.add(al);
    // legs with foot pads and braces
    for (const lx of [-len * 0.35, len * 0.35]) for (const lz of [-1.6, 1.6]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.5, 12), darkMetal); leg.position.set(lx, 0.6, lz); g.add(leg);
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.12, 16), darkMetal); pad.position.set(lx, -0.08, lz); g.add(pad);
      const brace = tube(0.05, 1.7, alu, 8); brace.position.set(lx + (lx > 0 ? -0.5 : 0.5), 0.75, lz); brace.rotation.z = lx > 0 ? -0.9 : 0.9; g.add(brace);
    }
    // windows with frames
    for (let k = -2; k <= 2; k++) {
      const fr = new THREE.Mesh(new RoundedBoxGeometry(1.05, 0.62, 0.16, 3, 0.07), darkMetal); fr.position.set(k * 1.8, 3.25, R - 0.05); g.add(fr);
      const win = new THREE.Mesh(new RoundedBoxGeometry(0.88, 0.46, 0.12, 3, 0.05), winGlow); win.position.set(k * 1.8, 3.25, R - 0.01); g.add(win);
    }
    // service pipes along the hull + roof gear
    for (const pz of [-1.15, -0.85]) { const p = tube(0.08, len * 0.9, alu, 10); p.rotation.z = Math.PI / 2; p.position.set(0, Y - R + 0.35, pz - 0.9); g.add(p); }
    const vent = new THREE.Mesh(new RoundedBoxGeometry(1.4, 0.5, 1.0, 3, 0.08), hullMat(0.4, 0.2)); vent.position.set(-len * 0.2, Y + R - 0.05, 0); g.add(vent);
    const ant = tube(0.03, 1.6, alu, 6); ant.position.set(len * 0.3, Y + R + 0.7, 0.4); g.add(ant);
    const antTip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshStandardMaterial({ color: '#ff3030', emissive: '#ff2020', emissiveIntensity: 3 })); antTip.position.set(len * 0.3, Y + R + 1.5, 0.4); g.add(antTip);
    bake(g);
    g.rotation.y = rot;
    shadowed(place(g, x, z, 0.2));
    solids.push(g);
    const dx = Math.cos(rot), dz = -Math.sin(rot);
    for (let k = -len / 2; k <= len / 2; k += 3) colliders.push({ x: x + dx * k, z: z + dz * k, r: 2.9 });
    for (const k of [-len / 2 - 1.4, len / 2 + 1.4]) colliders.push({ x: x + dx * k, z: z + dz * k, r: 2.2 });
  };
  habitat(-9, 2, 0.15);
  habitat(8, -4, 1.4, 10);
  // greenhouse dome
  const gh = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(5, 5.2, 0.8, 64), hullMat(8, 0.25)); ring.position.y = 0.4; gh.add(ring);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(5, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), glass); dome.position.y = 0.8; gh.add(dome);
  // geodesic struts
  const strutGeo = new THREE.EdgesGeometry(new THREE.SphereGeometry(5.02, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2));
  const sp = strutGeo.attributes.position as THREE.BufferAttribute;
  const up = new THREE.Vector3(0, 1, 0), a = new THREE.Vector3(), b = new THREE.Vector3();
  const struts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.045, 1, 6), alu, sp.count / 2);
  for (let i = 0; i < sp.count; i += 2) {
    a.fromBufferAttribute(sp, i); b.fromBufferAttribute(sp, i + 1);
    const len = a.distanceTo(b); const mid = a.clone().add(b).multiplyScalar(0.5);
    const q2 = new THREE.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize());
    struts.setMatrixAt(i / 2, new THREE.Matrix4().compose(mid, q2, new THREE.Vector3(1, len, 1)));
  }
  struts.position.y = 0.8; gh.add(struts);
  const leafMat = new THREE.MeshStandardMaterial({ color: '#3f8f45', roughness: 0.7, side: THREE.DoubleSide });
  const bedMat = new THREE.MeshStandardMaterial({ color: '#3b2416', roughness: 1 });
  for (let k = 0; k < 4; k++) {
    const bed = new THREE.Mesh(new RoundedBoxGeometry(6, 0.5, 0.9, 2, 0.08), darkMetal); bed.position.set(0, 1.0, -2.4 + k * 1.6); gh.add(bed);
    const soil = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.05, 0.75), bedMat); soil.position.set(0, 1.27, -2.4 + k * 1.6); gh.add(soil);
    for (let j = 0; j < 9; j++) {
      const plant = new THREE.Group();
      for (let l = 0; l < 5; l++) { const leaf = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.5), leafMat); leaf.position.y = 0.2; leaf.rotation.set(0.5, (l / 5) * Math.PI * 2, 0); leaf.translateY(0.1); plant.add(leaf); }
      plant.position.set(-2.6 + j * 0.65, 1.3, -2.4 + k * 1.6); plant.scale.setScalar(0.7 + Math.random() * 0.6); gh.add(plant);
    }
  }
  bake(gh, [dome]);
  shadowed(place(gh, 2, 16)); colliders.push({ x: 2, z: 16, r: 5.4 }); solids.push(gh);
  dome.castShadow = false;
  // solar arrays
  for (let k = 0; k < 4; k++) {
    const sa = new THREE.Group();
    const pole = tube(0.1, 1.6, darkMetal, 10); pole.position.y = 0.8; sa.add(pole);
    const hinge = new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.25, 0.4, 2, 0.05), darkMetal); hinge.position.y = 1.62; sa.add(hinge);
    const panel = new THREE.Group(); panel.position.y = 1.72; panel.rotation.x = -0.5; sa.add(panel);
    const cells = new THREE.Mesh(new THREE.BoxGeometry(4, 0.04, 2.2), [alu, alu, solar, alu, alu, alu]); panel.add(cells);
    const frameM = new THREE.Mesh(new RoundedBoxGeometry(4.12, 0.08, 2.3, 2, 0.03), alu); frameM.position.y = -0.03; panel.add(frameM);
    bake(sa);
    sa.rotation.y = 0.3;
    shadowed(place(sa, -22 + k * 4.6, -12));
  }
  colliders.push({ x: -15, z: -12, r: 7.5 });
  // comms mast with blinking light
  const mast = new THREE.Group();
  const mpole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.25, 14, 12), darkMetal); mpole.position.y = 7; mast.add(mpole);
  for (let k = 1; k < 7; k++) { const rung = tube(0.03, 0.8, alu, 6); rung.rotation.z = Math.PI / 2; rung.position.set(0, k * 2, 0.22); mast.add(rung); }
  const dish = new THREE.Mesh(new THREE.SphereGeometry(1.6, 32, 12, 0, Math.PI * 2, 0, Math.PI / 3), new THREE.MeshStandardMaterial({ color: '#e6e2da', roughness: 0.4, metalness: 0.3, side: THREE.DoubleSide }));
  dish.position.y = 10; dish.rotation.x = 1.2; mast.add(dish);
  const feed = tube(0.04, 1.4, alu, 6); feed.position.set(0, 10.3, 0.6); feed.rotation.x = 1.2; mast.add(feed);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), new THREE.MeshStandardMaterial({ color: '#ff3030', emissive: '#ff2020', emissiveIntensity: 3 }));
  beacon.position.y = 14.2; mast.add(beacon);
  animated.push((t) => { (beacon.material as THREE.MeshStandardMaterial).emissiveIntensity = Math.sin(t * 4) > 0.5 ? 5 : 0.2; dish.rotation.y = t * 0.2; });
  shadowed(place(mast, 15, 10)); colliders.push({ x: 15, z: 10, r: 0.8 });
  // pressurised rover
  const rover = new THREE.Group();
  const rb = new THREE.Mesh(new RoundedBoxGeometry(3.6, 1.2, 2.2, 4, 0.3), hullMat(0.9, 0.35)); rb.position.y = 1.35; rover.add(rb);
  const cab = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.9, 1.9, 4, 0.3), hullMat(0.4, 0.3)); cab.position.set(0.9, 2.25, 0); rover.add(cab);
  const visor = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.6, 1.7, 3, 0.1), glass); visor.position.set(1.6, 2.25, 0); rover.add(visor);
  const tyreMat = new THREE.MeshStandardMaterial({ color: '#25211e', roughness: 0.9, ...pbr('rock', 3, 1, { orm: false }) }); tyreMat.map = null;
  for (const wx of [-1.25, 0, 1.25]) for (const wz of [-1.3, 1.3]) {
    const wg = new THREE.Group(); wg.position.set(wx, 0.55, wz);
    const tyre = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.17, 12, 28), tyreMat); wg.add(tyre);
    for (let t = 0; t < 14; t++) { const lug = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.36), tyreMat); const ang = (t / 14) * Math.PI * 2; lug.position.set(Math.cos(ang) * 0.57, Math.sin(ang) * 0.57, 0); lug.rotation.z = ang; wg.add(lug); }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.3, 16), alu); hub.rotation.x = Math.PI / 2; wg.add(hub);
    rover.add(wg);
    const arm = new THREE.Mesh(new RoundedBoxGeometry(0.7, 0.12, 0.12, 2, 0.04), darkMetal); arm.position.set(wx, 0.75, wz * 0.8); arm.rotation.z = 0.35; rover.add(arm);
  }
  const roverMast = tube(0.05, 1.0, alu, 8); roverMast.position.set(-1.2, 2.4, 0.6); rover.add(roverMast);
  const camHead = new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.22, 0.25, 2, 0.05), darkMetal); camHead.position.set(-1.2, 2.95, 0.6); rover.add(camHead);
  const lightBar = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.12, 1.4, 2, 0.04), winGlow); lightBar.position.set(1.66, 2.7, 0); rover.add(lightBar);
  bake(rover);
  rover.rotation.y = -0.6;
  shadowed(place(rover, -4, -14)); colliders.push({ x: -4, z: -14, r: 2.2 }); solids.push(rover);
  // supply crates
  const crateMat = hullMat(0.35, 0.35); crateMat.color.set('#9aa1ab');
  const crateGeo = new RoundedBoxGeometry(1.2, 1.2, 1.2, 3, 0.07);
  const bandGeo = new RoundedBoxGeometry(1.24, 0.14, 1.24, 2, 0.04);
  for (const [x, z] of [[4, 4], [5.4, 4.6], [4.6, 5.8], [-16, 8], [-15, 9.4]] as [number, number][]) {
    const c = new THREE.Group();
    c.add(new THREE.Mesh(crateGeo, crateMat));
    for (const by of [-0.38, 0.38]) { const band = new THREE.Mesh(bandGeo, orange); band.position.y = by; c.add(band); }
    bake(c); c.rotation.y = Math.random(); shadowed(place(c, x, z, -0.6)); colliders.push({ x, z, r: 0.9 }); solids.push(c);
  }

  // ---------- alien city ----------
  const obsidian = new THREE.MeshStandardMaterial({ color: '#c9b8d6', roughness: 1, metalness: 1, envMapIntensity: 1.2, ...pbr('alien', 3, 6) });
  const carapace = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, metalness: 1, emissive: '#35ff9a', emissiveIntensity: 0.9, emissiveMap: emissiveTex('alien_emis.jpg', 4, 2), ...pbr('alien', 4, 2) });
  carapace.normalScale.set(1.5, 1.5);
  const glowGreen = new THREE.MeshStandardMaterial({ color: '#56ffb0', emissive: '#35ff9a', emissiveIntensity: 2.2 });
  const glowTeal = new THREE.MeshStandardMaterial({ color: '#7ff6ff', emissive: '#3ce8ff', emissiveIntensity: 2.0, roughness: 0.2 });

  const spire = (x: number, z: number, h: number) => {
    const g = new THREE.Group();
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const r = 4.2 * Math.pow(1 - t, 1.6) + 0.6 + Math.sin(t * Math.PI * 3) * 0.35 + (t > 0.82 ? Math.sin((t - 0.82) / 0.18 * Math.PI) * 2.2 : 0);
      pts.push(new THREE.Vector2(Math.max(0.05, r), t * h));
    }
    const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 20), obsidian); g.add(body);
    for (let k = 1; k <= 4; k++) {
      const t = k / 5.2;
      const rr = 4.2 * Math.pow(1 - t, 1.6) + 0.75;
      const band = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.12, 6, 32), glowGreen);
      band.rotation.x = Math.PI / 2; band.position.y = t * h; g.add(band);
    }
    const orb = new THREE.Mesh(new THREE.SphereGeometry(1.1, 16, 12), glowTeal); orb.position.y = h * 0.92; g.add(orb);
    const phase = Math.random() * 6;
    animated.push((t) => { orb.scale.setScalar(1 + Math.sin(t * 2 + phase) * 0.15); });
    shadowed(place(g, x, z, 0.5));
    colliders.push({ x, z, r: 4.4 }); solids.push(g);
  };
  const hive = (x: number, z: number, r: number, faceAngle: number) => {
    const g = new THREE.Group();
    const shell = new THREE.Mesh(new THREE.SphereGeometry(r, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2), carapace); g.add(shell);
    // ribs
    for (let k = 0; k < 10; k++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(r * 1.01, 0.18, 6, 32, Math.PI), obsidian);
      rib.rotation.y = (k / 10) * Math.PI; g.add(rib);
    }
    // glowing pods
    for (let k = 0; k < 14; k++) {
      const a = Math.random() * Math.PI * 2, e = 0.2 + Math.random() * 0.9;
      const pod = new THREE.Mesh(new THREE.SphereGeometry(0.25 + Math.random() * 0.25, 8, 6), glowGreen);
      pod.position.set(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r); g.add(pod);
    }
    // portal (spawn point)
    const pr = Math.min(3.2, r * 0.38);
    const portalGroup = new THREE.Group();
    const ringM = new THREE.Mesh(new THREE.TorusGeometry(pr, 0.35, 10, 40), glowGreen);
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(pr, 40),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: { t: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: `varying vec2 vUv; uniform float t;
          void main(){ vec2 p = vUv - 0.5; float r = length(p) * 2.0; float a = atan(p.y, p.x);
            float s = sin(a * 5.0 + r * 12.0 - t * 4.0) * 0.5 + 0.5;
            vec3 col = mix(vec3(0.05,0.3,0.15), vec3(0.4,1.0,0.7), s * (1.0 - r));
            gl_FragColor = vec4(col, (1.0 - r * 0.6) * 0.9); }`,
      }),
    );
    portalGroup.add(ringM); portalGroup.add(disc);
    const px = Math.cos(faceAngle) * r * 0.92, pz = Math.sin(faceAngle) * r * 0.92;
    portalGroup.position.set(px, pr + 0.2, pz);
    portalGroup.lookAt(px * 3, pr + 0.2, pz * 3);
    g.add(portalGroup);
    animated.push((t) => { (disc.material as THREE.ShaderMaterial).uniforms.t.value = t; ringM.rotation.z = t * 0.5; });
    shadowed(place(g, x, z, 0.8));
    shell.castShadow = true;
    colliders.push({ x, z, r: r * 0.95 }); solids.push(g);
    const wp = new THREE.Vector3(x + Math.cos(faceAngle) * (r + 2.5), 0, z + Math.sin(faceAngle) * (r + 2.5));
    wp.y = heightAt(wp.x, wp.z);
    portals.push({ pos: wp, ring: ringM, disc });
  };
  const crystals = (x: number, z: number, n: number) => {
    const g = new THREE.Group();
    for (let k = 0; k < n; k++) {
      const h = 1.5 + Math.random() * 4;
      const c = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), glowTeal);
      c.scale.set(0.35 + Math.random() * 0.3, h, 0.35 + Math.random() * 0.3);
      c.position.set((Math.random() - 0.5) * 3, h * 0.6, (Math.random() - 0.5) * 3);
      c.rotation.set((Math.random() - 0.5) * 0.6, Math.random() * 6, (Math.random() - 0.5) * 0.6);
      g.add(c);
    }
    shadowed(place(g, x, z, 0.3)); colliders.push({ x, z, r: 2.2 }); solids.push(g);
  };
  const arch = (x: number, z: number, rot: number) => {
    const a = new THREE.Mesh(new THREE.TorusGeometry(9, 0.9, 10, 40, Math.PI), obsidian);
    a.rotation.y = rot;
    shadowed(place(a, x, z, 1));
    for (const s of [-9, 9]) colliders.push({ x: x + Math.cos(rot) * s, z: z - Math.sin(rot) * s, r: 1.2 });
    solids.push(a);
  };
  const pylon = (x: number, z: number) => {
    const g = new THREE.Group();
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.2, 9, 6), obsidian); p.position.y = 4.5; g.add(p);
    const r1 = new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.1, 6, 30), glowGreen); r1.position.y = 10.5; g.add(r1);
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.08, 6, 30), glowTeal); r2.position.y = 10.5; g.add(r2);
    const ph = Math.random() * 6;
    animated.push((t) => { r1.rotation.x = t + ph; r1.rotation.y = t * 0.7; r2.rotation.x = -t * 1.3; r2.rotation.z = t; r1.position.y = r2.position.y = 10.5 + Math.sin(t + ph) * 0.4; });
    shadowed(place(g, x, z)); colliders.push({ x, z, r: 1.3 }); solids.push(g);
  };

  const cityAngles = [0.3, 1.2, 2.0, 2.9, 3.7, 4.5, 5.4];
  cityAngles.forEach((a, k) => {
    const r = 78 + (k % 3) * 9;
    spire(Math.cos(a) * r, Math.sin(a) * r, 28 + (k % 4) * 7);
    const ha = a + 0.38, hr = 60 + (k % 2) * 8;
    hive(Math.cos(ha) * hr, Math.sin(ha) * hr, 7 + (k % 3) * 1.5, ha + Math.PI);
    crystals(Math.cos(a - 0.25) * 52, Math.sin(a - 0.25) * 52, 6 + (k % 3) * 2);
    pylon(Math.cos(a + 0.18) * 95, Math.sin(a + 0.18) * 95);
  });
  arch(Math.cos(0.75) * 82, Math.sin(0.75) * 82, -0.75 + Math.PI / 2);
  arch(Math.cos(3.3) * 84, Math.sin(3.3) * 84, -3.3 + Math.PI / 2);
  arch(Math.cos(4.95) * 80, Math.sin(4.95) * 80, -4.95 + Math.PI / 2);
  // distant megastructure on the horizon
  const mega = new THREE.Mesh(new THREE.ConeGeometry(14, 120, 8, 1, true), obsidian);
  mega.position.set(-160, heightAt(-160, -170) + 55, -170); scene.add(mega);
  const megaOrb = new THREE.Mesh(new THREE.SphereGeometry(5, 16, 12), glowGreen); megaOrb.position.set(-160, heightAt(-160, -170) + 120, -170); scene.add(megaOrb);

  // ---------- drifting dust ----------
  const DN = lowSpec ? 900 : 1800;
  const dg = new THREE.BufferGeometry();
  const dp = new Float32Array(DN * 3);
  for (let i = 0; i < DN; i++) { dp[i * 3] = (Math.random() - 0.5) * 80; dp[i * 3 + 1] = Math.random() * 14; dp[i * 3 + 2] = (Math.random() - 0.5) * 80; }
  dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: '#f0b080', size: 0.09, transparent: true, opacity: 0.55, depthWrite: false }));
  dust.frustumCulled = false;
  scene.add(dust);

  return { scene, colliders, solids, portals, sun, dust, animated, envScene, spawn: new THREE.Vector3(0, heightAt(0, 27), 27) };
}
