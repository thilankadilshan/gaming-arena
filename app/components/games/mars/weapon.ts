import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pbr, uvScale } from './textures';

export interface Weapon {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  rig: THREE.Group;     // moved for bob / recoil / reload
  flash: THREE.Mesh;
  flashLight: THREE.PointLight;
  ammoBar: THREE.Mesh;
  mag: THREE.Mesh;
}

// ---------------------------------------------------------------------------
// AK-47 view model. Units are roughly metres; the gun points down -Z, the bore
// runs along y = BORE and the iron-sight line along y = SIGHT (aligned with the
// ADS camera offset in MissionMars). Parts are extruded from real side / cross
// profiles with bevelled edges, so nothing reads as a box.
// ---------------------------------------------------------------------------
const BORE = 0.012;
const SIGHT = 0.092;

type P = [number, number];

/** Side profile (z, y) extruded across X, centred on x = cx. */
function side(pts: P[] | ((s: THREE.Shape) => void), thick: number, bevel = 0.002, cx = 0, holes: P[][] = []) {
  const s = new THREE.Shape();
  if (typeof pts === 'function') pts(s);
  else { s.moveTo(-pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) s.lineTo(-pts[i][0], pts[i][1]); s.closePath(); }
  for (const h of holes) { const p = new THREE.Path(); p.moveTo(-h[0][0], h[0][1]); for (let i = 1; i < h.length; i++) p.lineTo(-h[i][0], h[i][1]); p.closePath(); s.holes.push(p); }
  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.0005, thick - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.9,
    bevelSegments: 3, curveSegments: 18,
  });
  g.translate(0, 0, -(thick - bevel * 2) / 2);
  g.rotateY(Math.PI / 2);   // shape x (= -z) -> world z, extrude -> world x
  g.translate(cx, 0, 0);
  return g;
}

/** Cross-section (x, y) extruded along Z from z0 to z1. */
function cross(build: (s: THREE.Shape) => void, z0: number, z1: number, bevel = 0.0015) {
  const s = new THREE.Shape(); build(s);
  const len = Math.abs(z1 - z0);
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.0005, len - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.9, bevelSegments: 2, curveSegments: 20 });
  g.translate(0, 0, Math.min(z0, z1) + bevel);
  return g;
}

function roundRect(s: THREE.Shape | THREE.Path, x0: number, y0: number, x1: number, y1: number, r: number) {
  s.moveTo(x0 + r, y0);
  s.lineTo(x1 - r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r);
  s.lineTo(x1, y1 - r); s.quadraticCurveTo(x1, y1, x1 - r, y1);
  s.lineTo(x0 + r, y1); s.quadraticCurveTo(x0, y1, x0, y1 - r);
  s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0);
}

/** Cylinder along Z. */
function tubeZ(r: number, z0: number, z1: number, y = BORE, x = 0, seg = 24, r2 = r) {
  const g = new THREE.CylinderGeometry(r2, r, Math.abs(z1 - z0), seg, 1);
  uvScale(g, 2 * Math.PI * r * 4, Math.abs(z1 - z0) * 4);
  g.rotateX(Math.PI / 2);
  g.translate(x, y, (z0 + z1) / 2);
  return g;
}
/** Cylinder along X (pins, rivets, knobs). */
function pinX(r: number, len: number, z: number, y: number, x = 0, seg = 12) {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  g.rotateZ(Math.PI / 2); g.translate(x, y, z);
  return g;
}

function merge(list: THREE.BufferGeometry[]) {
  const ok = list.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
    return n;
  });
  const m = mergeGeometries(ok, false)!;
  m.computeBoundingSphere();
  return m;
}

export function buildWeapon(): Weapon {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.01, 10);
  // lit like the outdoor scene: warm sun from up-right, red bounce from the ground, cool sky rim
  scene.add(new THREE.HemisphereLight('#ffe2c8', '#5a2614', 0.6));
  const key = new THREE.DirectionalLight('#ffdcb0', 2.6); key.position.set(-0.7, 1.7, 1.1); scene.add(key);
  const fill = new THREE.DirectionalLight('#ff9a60', 0.55); fill.position.set(1, -0.4, 0.5); scene.add(fill);
  const rim = new THREE.DirectionalLight('#9fc2ff', 1.2); rim.position.set(-0.8, 0.7, -1.2); scene.add(rim);

  // ---------- materials ----------
  const steel = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 1, envMapIntensity: 1.5, ...pbr('steel', 8, 8) });
  steel.normalScale.set(0.6, 0.6);
  const darkSteel = new THREE.MeshStandardMaterial({ color: '#9a9a9a', metalness: 1, roughness: 1, envMapIntensity: 1.3, ...pbr('steel', 10, 10) });
  const wood = new THREE.MeshPhysicalMaterial({ color: '#ffffff', metalness: 0, roughness: 1, clearcoat: 0.55, clearcoatRoughness: 0.35, envMapIntensity: 0.9, ...pbr('wood', 3.2, 9) });
  wood.metalnessMap = null; wood.normalScale.set(0.7, 0.7);
  const bakelite = new THREE.MeshPhysicalMaterial({ color: '#6a3a26', metalness: 0, roughness: 1, clearcoat: 0.3, clearcoatRoughness: 0.5, ...pbr('wood', 6, 14) });
  bakelite.metalnessMap = null;
  const black = new THREE.MeshStandardMaterial({ color: '#050505', roughness: 0.9 });
  const glove = new THREE.MeshStandardMaterial({ color: '#2f3129', roughness: 0.82, metalness: 0, ...pbr('rock', 14, 14, { orm: false }) });
  glove.map = null; glove.normalScale.set(0.35, 0.35);
  const sleeve = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, metalness: 0, ...pbr('fabric', 2, 2) });
  sleeve.metalnessMap = null;
  const patch = new THREE.MeshStandardMaterial({ color: '#d0581f', roughness: 0.8 });

  const rig = new THREE.Group();
  const gun = new THREE.Group();
  rig.add(gun);
  const add = (g: THREE.BufferGeometry, m: THREE.Material) => { const mesh = new THREE.Mesh(g, m); gun.add(mesh); return mesh; };

  // ---------- barrel group ----------
  const steelParts: THREE.BufferGeometry[] = [];
  const darkParts: THREE.BufferGeometry[] = [];
  // barrel
  steelParts.push(tubeZ(0.0105, -0.565, -0.17));
  // slant muzzle brake (AKM style) + bore
  steelParts.push(tubeZ(0.0135, -0.607, -0.563, BORE, 0, 24, 0.013));
  steelParts.push(tubeZ(0.0118, -0.563, -0.552));
  const bore = new THREE.CircleGeometry(0.0062, 18); bore.rotateY(Math.PI); bore.translate(0, BORE, -0.6075);
  // front sight base (wraps the barrel) + hooded post
  steelParts.push(cross((s) => roundRect(s, -0.0145, BORE - 0.016, 0.0145, 0.032, 0.008), -0.553, -0.512, 0.0015));
  steelParts.push(cross((s) => {
    s.moveTo(-0.0155, 0.028); s.lineTo(0.0155, 0.028); s.lineTo(0.0155, SIGHT + 0.004); s.lineTo(0.0112, SIGHT + 0.004);
    s.lineTo(0.0112, 0.07); s.absarc(0, 0.07, 0.0112, 0, Math.PI, true); s.lineTo(-0.0112, SIGHT + 0.004); s.lineTo(-0.0155, SIGHT + 0.004); s.closePath();
  }, -0.538, -0.524, 0.0012));
  const post = new THREE.CylinderGeometry(0.0016, 0.0019, SIGHT - 0.058, 10); post.translate(0, (SIGHT + 0.058) / 2, -0.531);
  steelParts.push(post);
  // bayonet lug + cleaning rod
  steelParts.push(cross((s) => roundRect(s, -0.006, BORE - 0.03, 0.006, BORE - 0.012, 0.003), -0.55, -0.5, 0.001));
  darkParts.push(tubeZ(0.0028, -0.548, -0.2, BORE - 0.022, 0, 10));
  // gas block + gas tube
  steelParts.push(cross((s) => roundRect(s, -0.0135, BORE - 0.014, 0.0135, 0.059, 0.0125), -0.402, -0.372, 0.0018));
  steelParts.push(tubeZ(0.0112, -0.398, -0.355, 0.045, 0, 20));
  // handguard retainers
  steelParts.push(cross((s) => roundRect(s, -0.0275, -0.044, 0.0275, 0.031, 0.013), -0.36, -0.347, 0.0012));
  steelParts.push(cross((s) => roundRect(s, -0.0255, -0.046, 0.0255, 0.03, 0.012), -0.185, -0.166, 0.0012));
  // rear sight block, leaf and notch
  steelParts.push(cross((s) => roundRect(s, -0.0195, 0.018, 0.0195, 0.064, 0.008), -0.172, -0.112, 0.0018));
  steelParts.push(side([[-0.168, 0.062], [-0.118, 0.069], [-0.118, 0.074], [-0.168, 0.067]], 0.022, 0.0008));
  steelParts.push(cross((s) => {
    s.moveTo(-0.0125, 0.066); s.lineTo(0.0125, 0.066); s.lineTo(0.0125, SIGHT + 0.006); s.lineTo(0.0024, SIGHT + 0.006);
    s.lineTo(0.0011, SIGHT - 0.0015); s.lineTo(-0.0011, SIGHT - 0.0015); s.lineTo(-0.0024, SIGHT + 0.006); s.lineTo(-0.0125, SIGHT + 0.006); s.closePath();
  }, -0.124, -0.118, 0.0006));
  darkParts.push(cross((s) => roundRect(s, -0.0135, 0.066, 0.0135, 0.075, 0.002), -0.15, -0.138, 0.0008)); // sight slider

  // ---------- receiver ----------
  steelParts.push(cross((s) => roundRect(s, -0.0235, -0.05, 0.0235, 0.034, 0.005), -0.168, 0.118, 0.0025));
  // dust cover with stamped ribs
  const dustArch = (k: number) => (s: THREE.Shape) => { s.moveTo(-0.0225 * k, 0.028); s.absarc(0, 0.034, 0.0225 * k, Math.PI + 0.27, -0.27, true); s.closePath(); };
  darkParts.push(cross(dustArch(1), -0.108, 0.122, 0.003));
  for (const z of [-0.02, 0.025, 0.07]) darkParts.push(cross(dustArch(1.05), z, z + 0.007, 0.0015));
  darkParts.push(pinX(0.0045, 0.012, 0.124, 0.03, 0, 14).rotateY(0));          // recoil-spring button
  // rivets
  for (const [z, y] of [[-0.158, -0.03], [-0.146, -0.03], [-0.158, 0.012], [0.085, -0.035], [0.1, -0.035], [0.1, 0.005], [-0.06, -0.044]] as P[])
    steelParts.push(pinX(0.0024, 0.0505, z, y, 0, 10));
  // magwell dimples (AKM) - shallow pads on each side
  for (const x of [-0.0236, 0.0236]) darkParts.push(side([[-0.098, -0.042], [-0.045, -0.042], [-0.045, -0.026], [-0.098, -0.026]], 0.0015, 0.0005, x));
  // ejection port (right) with bolt visible
  gun.add(new THREE.Mesh(side([[-0.09, 0.004], [-0.012, 0.004], [-0.012, 0.03], [-0.09, 0.03]], 0.002, 0, 0.0237), black));
  steelParts.push(side([[-0.085, 0.009], [-0.03, 0.009], [-0.03, 0.025], [-0.085, 0.025]], 0.003, 0.0008, 0.0245));
  // charging handle
  steelParts.push(pinX(0.0042, 0.03, -0.072, 0.018, 0.036, 12));
  const knob = new THREE.SphereGeometry(0.0085, 16, 12); knob.scale(1.1, 0.85, 0.9); knob.translate(0.053, 0.018, -0.072); steelParts.push(knob);
  // selector lever (right)
  steelParts.push(side([[-0.098, 0.022], [-0.085, 0.03], [0.07, 0.018], [0.07, 0.008], [-0.085, 0.012], [-0.1, 0.002], [-0.104, 0.008]], 0.003, 0.0008, 0.0252));
  // trigger guard + trigger
  {
    const s = new THREE.Shape(); roundRect(s, -0.05, -0.09, 0.06, -0.046, 0.016);
    const h = new THREE.Path(); roundRect(h, -0.041, -0.0825, 0.051, -0.0495, 0.011); s.holes.push(h);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.0012, bevelSize: 0.001, bevelSegments: 2, curveSegments: 16 });
    g.translate(0, 0, -0.003); g.rotateY(Math.PI / 2); steelParts.push(g);
  }
  steelParts.push(side([[-0.002, -0.049], [0.008, -0.049], [0.006, -0.06], [0.011, -0.074], [0.006, -0.077], [-0.0015, -0.063]], 0.0055, 0.0012));
  // stock tang + butt plate
  steelParts.push(side([[0.112, 0.026], [0.15, 0.02], [0.15, 0.008], [0.112, 0.014]], 0.03, 0.001));
  steelParts.push(side([[0.395, 0.003], [0.408, 0.004], [0.414, -0.118], [0.401, -0.121]], 0.044, 0.002));
  // sling loop at butt
  const loop = new THREE.TorusGeometry(0.012, 0.0022, 8, 20); loop.rotateY(Math.PI / 2); loop.translate(-0.026, -0.08, 0.33); steelParts.push(loop);

  add(merge(steelParts), steel).name = 'steel';
  add(merge(darkParts), darkSteel).name = 'darkSteel';
  add(bore, black);

  // ---------- wood furniture ----------
  // lower handguard (with palm swells)
  add(cross((s) => {
    s.moveTo(-0.022, 0.03); s.lineTo(-0.027, 0.0); s.quadraticCurveTo(-0.03, -0.043, 0, -0.046); s.quadraticCurveTo(0.03, -0.043, 0.027, 0.0); s.lineTo(0.022, 0.03); s.closePath();
  }, -0.346, -0.186, 0.004), wood);
  // upper handguard over the gas tube
  add(cross((s) => { s.moveTo(-0.0185, 0.031); s.absarc(0, 0.046, 0.0185, Math.PI + 0.9, -0.9, true); s.closePath(); }, -0.356, -0.192, 0.004), wood);
  // stock: classic drop, rounded wrist
  add(side((s) => {
    s.moveTo(-0.11, 0.029);
    s.quadraticCurveTo(-0.2, 0.024, -0.398, 0.004);
    s.lineTo(-0.402, -0.12);
    s.quadraticCurveTo(-0.32, -0.112, -0.24, -0.088);
    s.quadraticCurveTo(-0.17, -0.062, -0.138, -0.052);
    s.quadraticCurveTo(-0.118, -0.046, -0.11, -0.046);
    s.closePath();
  }, 0.043, 0.008), wood);
  // pistol grip (bakelite)
  add(side((s) => {
    s.moveTo(-0.052, -0.05); s.lineTo(-0.1, -0.05);
    s.quadraticCurveTo(-0.112, -0.09, -0.137, -0.158);
    s.quadraticCurveTo(-0.14, -0.172, -0.122, -0.174);
    s.lineTo(-0.1, -0.172);
    s.quadraticCurveTo(-0.088, -0.17, -0.083, -0.155);
    s.quadraticCurveTo(-0.068, -0.1, -0.052, -0.05);
  }, 0.031, 0.007), bakelite);

  // ---------- curved magazine (one mesh, animated on reload) ----------
  const MAGY = -0.12;
  const magBody = side((s) => {
    s.moveTo(0.1, -0.048); s.lineTo(0.038, -0.048);
    s.quadraticCurveTo(0.046, -0.175, 0.11, -0.262);
    s.lineTo(0.178, -0.251);
    s.quadraticCurveTo(0.104, -0.17, 0.1, -0.048);
  }, 0.026, 0.003);
  const magParts: THREE.BufferGeometry[] = [magBody];
  const lerp2 = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  for (const t of [0.3, 0.68]) for (const x of [-0.0135, 0.0135]) {
    const p0 = lerp2([-0.1, -0.058], [-0.038, -0.058], t), c = lerp2([-0.104, -0.17], [-0.046, -0.175], t), p2 = lerp2([-0.176, -0.246], [-0.112, -0.255], t);
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x, p0[1], p0[0]), new THREE.Vector3(x, c[1], c[0]), new THREE.Vector3(x, p2[1], p2[0]));
    magParts.push(new THREE.TubeGeometry(curve, 24, 0.0022, 6, false));
  }
  const floor = new THREE.BoxGeometry(0.03, 0.007, 0.075); floor.rotateX(-0.15); floor.translate(0, -0.259, -0.144); magParts.push(floor);
  const magGeo = merge(magParts); magGeo.translate(0, -MAGY, 0);
  const mag = new THREE.Mesh(magGeo, darkSteel); mag.position.y = MAGY; gun.add(mag);

  // kept for the HUD hook in MissionMars (the AK has no ammo counter on the gun)
  const ammoBar = new THREE.Mesh(new THREE.BoxGeometry(0.001, 0.001, 0.001), black); ammoBar.visible = false; gun.add(ammoBar);

  // ---------- gloved hands + sleeves ----------
  const capsule = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 6, 12);
  const hand = (palm: THREE.Vector3, palmRot: THREE.Euler, fingers: { p: THREE.Vector3; r: THREE.Euler; len: number }[], forearm: { p: THREE.Vector3; r: THREE.Euler }) => {
    const parts: THREE.BufferGeometry[] = [];
    const pg = new THREE.SphereGeometry(1, 20, 14); pg.scale(0.024, 0.044, 0.04);
    pg.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(palmRot)); pg.translate(palm.x, palm.y, palm.z); parts.push(pg);
    for (const f of fingers) { const g = capsule(0.0085, f.len); g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(f.r)); g.translate(f.p.x, f.p.y, f.p.z); parts.push(g); }
    const cuff = new THREE.CylinderGeometry(0.036, 0.034, 0.03, 20); cuff.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(forearm.r));
    const cp = forearm.p.clone(); cuff.translate(cp.x, cp.y, cp.z); parts.push(cuff);
    gun.add(new THREE.Mesh(merge(parts), glove));
    // sleeve running back towards the camera
    const arm = new THREE.CylinderGeometry(0.046, 0.06, 0.42, 24, 4);
    const ap = arm.attributes.position as THREE.BufferAttribute; // a few folds in the fabric
    for (let i = 0; i < ap.count; i++) { const y = ap.getY(i), a = Math.atan2(ap.getZ(i), ap.getX(i)); const k = 1 + Math.sin(y * 38 + a * 2) * 0.035 + Math.sin(a * 5) * 0.015; ap.setX(i, ap.getX(i) * k); ap.setZ(i, ap.getZ(i) * k); }
    arm.computeVertexNormals();
    arm.translate(0, -0.225, 0);
    arm.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(forearm.r));
    arm.translate(cp.x, cp.y, cp.z);
    gun.add(new THREE.Mesh(arm, sleeve));
    return cp;
  };
  // right hand on the pistol grip, thumb over the top
  hand(new THREE.Vector3(0.016, -0.105, 0.112), new THREE.Euler(-0.35, 0, 0.1),
    [0, 1, 2, 3].map((i) => ({ p: new THREE.Vector3(-0.004, -0.075 - i * 0.02, 0.08 + i * 0.006), r: new THREE.Euler(0, 0, Math.PI / 2 + 0.15), len: 0.03 - (i === 3 ? 0.006 : 0) }))
      .concat([{ p: new THREE.Vector3(-0.022, -0.06, 0.1), r: new THREE.Euler(0.4, 0, 0.2), len: 0.032 }]),
    { p: new THREE.Vector3(0.02, -0.15, 0.14), r: new THREE.Euler(-1.15, 0, 0.12) });
  // left hand cupping the lower handguard
  const lp = hand(new THREE.Vector3(0.0, -0.058, -0.262), new THREE.Euler(0, 0, Math.PI / 2),
    [0, 1, 2, 3].map((i) => ({ p: new THREE.Vector3(-0.03, -0.022 + Math.sin(i) * 0.002, -0.3 + i * 0.019), r: new THREE.Euler(0, 0, 0.35), len: 0.03 }))
      .concat([{ p: new THREE.Vector3(0.03, -0.02, -0.27), r: new THREE.Euler(0, 0, -0.4), len: 0.03 }]),
    { p: new THREE.Vector3(-0.02, -0.09, -0.235), r: new THREE.Euler(-1.25, 0, -0.35) });
  // velcro flag patch on the left sleeve
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.035, 0.022), patch);
  flag.position.set(lp.x - 0.06, lp.y - 0.06, lp.z + 0.13); flag.rotation.set(-1.1, -1.2, 0); gun.add(flag);

  gun.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = false; m.receiveShadow = false; } });

  // ---------- muzzle flash ----------
  const flashTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!;
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,235,1)'); g.addColorStop(0.18, 'rgba(255,214,120,0.95)'); g.addColorStop(0.5, 'rgba(255,140,40,0.35)'); g.addColorStop(1, 'rgba(255,100,10,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    x.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + 0.3;
      const gg = x.createLinearGradient(64, 64, 64 + Math.cos(a) * 62, 64 + Math.sin(a) * 62); gg.addColorStop(0, 'rgba(255,230,170,0.9)'); gg.addColorStop(1, 'rgba(255,140,40,0)');
      x.strokeStyle = gg; x.lineWidth = 7; x.lineCap = 'round'; x.beginPath(); x.moveTo(64, 64); x.lineTo(64 + Math.cos(a) * 62, 64 + Math.sin(a) * 62); x.stroke();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const flashMat = new THREE.MeshBasicMaterial({ map: flashTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const flash = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), flashMat);
  flash.position.set(0, BORE, -0.625); flash.visible = false; gun.add(flash);
  // side cone of the flash so it reads from the hip angle too
  const cone = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.16), flashMat); cone.rotation.set(Math.PI / 2, 0, 0); cone.position.set(0, 0, -0.05); flash.add(cone);
  const cone2 = cone.clone(); cone2.rotation.set(Math.PI / 2, Math.PI / 2, 0); flash.add(cone2);
  const flashLight = new THREE.PointLight('#ffb050', 0, 3); flashLight.position.set(0, 0.02, -0.64); gun.add(flashLight);

  gun.scale.setScalar(0.88);
  scene.add(rig);
  return { scene, camera, rig, flash, flashLight, ammoBar, mag };
}

// ---------- particles (CPU, pooled) ----------
export class Particles {
  points: THREE.Points;
  private pos: Float32Array; private col: Float32Array; private vel: Float32Array; private life: Float32Array; private max: Float32Array; private grav: Float32Array;
  private n: number; private next = 0;
  constructor(n: number, size: number, additive: boolean) {
    this.n = n;
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3); this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n); this.max = new Float32Array(n); this.grav = new Float32Array(n);
    for (let i = 0; i < n; i++) this.pos[i * 3 + 1] = -9999;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size, vertexColors: true, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, sizeAttenuation: true }));
    this.points.frustumCulled = false;
  }
  emit(p: THREE.Vector3, color: THREE.Color, count: number, speed: number, gravity = -9, up = 0, life = 0.6) {
    for (let k = 0; k < count; k++) {
      const i = this.next; this.next = (this.next + 1) % this.n;
      this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
      const a = Math.random() * Math.PI * 2, e = Math.random() * Math.PI - Math.PI / 2, s = speed * (0.3 + Math.random() * 0.8);
      this.vel[i * 3] = Math.cos(a) * Math.cos(e) * s; this.vel[i * 3 + 1] = Math.sin(e) * s + up; this.vel[i * 3 + 2] = Math.sin(a) * Math.cos(e) * s;
      const v = 0.75 + Math.random() * 0.4;
      this.col[i * 3] = color.r * v; this.col[i * 3 + 1] = color.g * v; this.col[i * 3 + 2] = color.b * v;
      this.life[i] = this.max[i] = life * (0.6 + Math.random() * 0.7); this.grav[i] = gravity;
    }
  }
  update(dt: number) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.pos[i * 3 + 1] = -9999; continue; }
      this.vel[i * 3 + 1] += this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const k = this.life[i] / this.max[i];
      this.col[i * 3] *= 0.985 + k * 0.015; this.col[i * 3 + 1] *= 0.985 + k * 0.015; this.col[i * 3 + 2] *= 0.985 + k * 0.015;
    }
    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.points.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }
}
