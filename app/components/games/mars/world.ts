import * as THREE from 'three';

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
}

function detailTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d')!;
  const img = x.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) {
    const px = i % 256, py = (i / 256) | 0;
    const n = fbm(px * 0.06, py * 0.06, 4) * 0.6 + Math.random() * 0.4;
    const v = Math.floor(185 + n * 70);
    img.data[i * 4] = v; img.data[i * 4 + 1] = v - 6; img.data[i * 4 + 2] = v - 12; img.data[i * 4 + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(70, 70);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function panelTexture(base: string, line: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = base; x.fillRect(0, 0, 128, 128);
  x.strokeStyle = line; x.lineWidth = 2;
  for (let i = 0; i <= 128; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 128); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(128, i); x.stroke(); }
  for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(120,70,40,${Math.random() * 0.15})`; x.fillRect(Math.random() * 128, Math.random() * 128, 8 + Math.random() * 20, 2 + Math.random() * 6); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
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
  // moons + earth
  const moonMat = new THREE.MeshBasicMaterial({ color: '#c9b8a6', fog: false });
  const phobos = new THREE.Mesh(new THREE.SphereGeometry(9, 16, 12), moonMat);
  phobos.position.set(300, 420, 520); scene.add(phobos);
  const deimos = new THREE.Mesh(new THREE.SphereGeometry(4, 12, 8), moonMat);
  deimos.position.set(-420, 380, 480); scene.add(deimos);
  const earth = new THREE.Mesh(new THREE.SphereGeometry(2.2, 12, 8), new THREE.MeshBasicMaterial({ color: '#7fb6ff', fog: false }));
  earth.position.set(150, 520, -560); scene.add(earth);

  // ---------- lights ----------
  scene.add(new THREE.HemisphereLight('#ffd9b8', '#5a2614', 0.75));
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
  const cLow = new THREE.Color('#6b2a14'), cMid = new THREE.Color('#b0532b'), cHigh = new THREE.Color('#d9925e'), cDust = new THREE.Color('#c9774a');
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
  const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: detailTexture(), roughness: 0.97, metalness: 0 }));
  terrain.receiveShadow = true;
  scene.add(terrain);

  const place = (o: THREE.Object3D, x: number, z: number, sink = 0) => { o.position.set(x, heightAt(x, z) - sink, z); scene.add(o); return o; };
  const shadowed = (o: THREE.Object3D) => { o.traverse((m) => { if ((m as THREE.Mesh).isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; };

  // ---------- rocks ----------
  const rockGeo = new THREE.IcosahedronGeometry(1, 1);
  const rp = rockGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rp.count; i++) { const k = 0.75 + Math.random() * 0.5; rp.setXYZ(i, rp.getX(i) * k, rp.getY(i) * k * 0.7, rp.getZ(i) * k); }
  rockGeo.computeVertexNormals();
  const rockMat = new THREE.MeshStandardMaterial({ color: '#7a3a22', roughness: 0.95, flatShading: true });
  const ROCKS = lowSpec ? 260 : 420;
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, ROCKS);
  rocks.castShadow = true; rocks.receiveShadow = true;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3();
  let ri = 0;
  for (let k = 0; k < ROCKS * 3 && ri < ROCKS; k++) {
    const a = Math.random() * Math.PI * 2, r = 12 + Math.pow(Math.random(), 0.7) * 200;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.hypot(x, z - 6) < 16 || Math.hypot(x, z - 27) < 5) continue;
    const s = Math.random() < 0.12 ? 1.6 + Math.random() * 2.2 : 0.25 + Math.random() * 0.9;
    q.setFromEuler(new THREE.Euler(Math.random(), Math.random() * 6, Math.random()));
    sv.set(s * (0.8 + Math.random() * 0.6), s, s * (0.8 + Math.random() * 0.6));
    m4.compose(new THREE.Vector3(x, heightAt(x, z) + s * 0.2, z), q, sv);
    rocks.setMatrixAt(ri++, m4);
    if (s > 1.4 && r < ARENA_R + 10) colliders.push({ x, z, r: s * 0.95 });
  }
  rocks.count = ri;
  scene.add(rocks);

  // ---------- human base: "Ares Outpost" ----------
  const white = new THREE.MeshStandardMaterial({ color: '#e9e4dc', roughness: 0.55, metalness: 0.15, map: panelTexture('#e9e4dc', '#b9b2a6') });
  const orange = new THREE.MeshStandardMaterial({ color: '#ff6b2c', roughness: 0.5 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: '#3a3d44', roughness: 0.45, metalness: 0.7 });
  const glass = new THREE.MeshStandardMaterial({ color: '#9fd8ff', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.35 });
  const solar = new THREE.MeshStandardMaterial({ color: '#1b2a55', roughness: 0.25, metalness: 0.6, emissive: '#0a1430', emissiveIntensity: 0.4 });

  const habitat = (x: number, z: number, rot: number, len = 12) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, len, 24, 1), white);
    body.rotation.z = Math.PI / 2; body.position.y = 2.7; g.add(body);
    for (const sx of [-len / 2, len / 2]) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(2.6, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), white);
      cap.rotation.z = sx > 0 ? -Math.PI / 2 : Math.PI / 2; cap.position.set(sx, 2.7, 0); g.add(cap);
    }
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(2.64, 2.64, 0.5, 24), orange);
    stripe.rotation.z = Math.PI / 2; stripe.position.set(len * 0.25, 2.7, 0); g.add(stripe);
    for (const lx of [-len * 0.35, len * 0.35]) for (const lz of [-1.6, 1.6]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 1.4, 8), darkMetal); leg.position.set(lx, 0.6, lz); g.add(leg);
    }
    for (let k = -2; k <= 2; k++) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.1), new THREE.MeshStandardMaterial({ color: '#ffd59a', emissive: '#ffb45a', emissiveIntensity: 1.4 }));
      win.position.set(k * 1.8, 3.2, 2.58); g.add(win);
    }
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
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(5, 5.2, 0.8, 32), white); ring.position.y = 0.4; gh.add(ring);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(5, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), glass); dome.position.y = 0.8; gh.add(dome);
  const frame = new THREE.Mesh(new THREE.SphereGeometry(5.02, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#d0cbc2', wireframe: true }));
  frame.position.y = 0.8; gh.add(frame);
  for (let k = 0; k < 14; k++) {
    const plant = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.2, 6), new THREE.MeshStandardMaterial({ color: '#3fa34d', roughness: 0.8 }));
    const a = k * 0.9, rr = 1 + (k % 3) * 1.2; plant.position.set(Math.cos(a) * rr, 1.4, Math.sin(a) * rr); gh.add(plant);
  }
  shadowed(place(gh, 2, 16)); colliders.push({ x: 2, z: 16, r: 5.4 }); solids.push(gh);
  // solar arrays
  for (let k = 0; k < 4; k++) {
    const sp = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.6, 6), darkMetal); pole.position.y = 0.8; sp.add(pole);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(4, 0.08, 2.2), solar); panel.position.y = 1.7; panel.rotation.x = -0.5; sp.add(panel);
    sp.rotation.y = 0.3;
    shadowed(place(sp, -22 + k * 4.6, -12));
  }
  colliders.push({ x: -15, z: -12, r: 7.5 });
  // comms mast with blinking light
  const mast = new THREE.Group();
  const mpole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.25, 14, 8), darkMetal); mpole.position.y = 7; mast.add(mpole);
  const dish = new THREE.Mesh(new THREE.SphereGeometry(1.6, 20, 10, 0, Math.PI * 2, 0, Math.PI / 3), white); dish.position.y = 10; dish.rotation.x = 1.2; mast.add(dish);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshStandardMaterial({ color: '#ff3030', emissive: '#ff2020', emissiveIntensity: 3 }));
  beacon.position.y = 14.2; mast.add(beacon);
  animated.push((t) => { (beacon.material as THREE.MeshStandardMaterial).emissiveIntensity = Math.sin(t * 4) > 0.5 ? 5 : 0.2; dish.rotation.y = t * 0.2; });
  shadowed(place(mast, 15, 10)); colliders.push({ x: 15, z: 10, r: 0.8 });
  // rover
  const rover = new THREE.Group();
  const rb = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.1, 2.2), white); rb.position.y = 1.3; rover.add(rb);
  const rc = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.8, 1.8), glass); rc.position.set(1, 2.2, 0); rover.add(rc);
  for (const wx of [-1.2, 0, 1.2]) for (const wz of [-1.25, 1.25]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.4, 14), darkMetal); w.rotation.x = Math.PI / 2; w.position.set(wx, 0.5, wz); rover.add(w);
  }
  rover.rotation.y = -0.6;
  shadowed(place(rover, -4, -14)); colliders.push({ x: -4, z: -14, r: 2.2 }); solids.push(rover);
  // supply crates
  const crateMat = new THREE.MeshStandardMaterial({ color: '#8a8f99', roughness: 0.6, metalness: 0.4, map: panelTexture('#8a8f99', '#5a5f69') });
  for (const [x, z] of [[4, 4], [5.4, 4.6], [4.6, 5.8], [-16, 8], [-15, 9.4]] as [number, number][]) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 1.2), crateMat);
    c.rotation.y = Math.random(); shadowed(place(c, x, z, -0.6)); colliders.push({ x, z, r: 0.9 }); solids.push(c);
  }

  // ---------- alien city ----------
  const obsidian = new THREE.MeshStandardMaterial({ color: '#2b1a36', roughness: 0.32, metalness: 0.65 });
  const carapace = new THREE.MeshStandardMaterial({ color: '#3b2048', roughness: 0.4, metalness: 0.4 });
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

  return { scene, colliders, solids, portals, sun, dust, animated, spawn: new THREE.Vector3(0, heightAt(0, 27), 27) };
}
