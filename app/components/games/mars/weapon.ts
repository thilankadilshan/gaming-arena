import * as THREE from 'three';

export interface Weapon {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  rig: THREE.Group;     // moved for bob / recoil / reload
  flash: THREE.Mesh;
  flashLight: THREE.PointLight;
  ammoBar: THREE.Mesh;
  mag: THREE.Mesh;
}

export function buildWeapon(): Weapon {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.01, 10);
  scene.add(new THREE.HemisphereLight('#ffe0c0', '#3a1a10', 1.1));
  const key = new THREE.DirectionalLight('#ffd7a8', 2.2); key.position.set(-1, 1.5, 1); scene.add(key);
  const rim = new THREE.DirectionalLight('#8fb8ff', 0.8); rim.position.set(1, 0.5, -1); scene.add(rim);

  const gunmetal = new THREE.MeshStandardMaterial({ color: '#2d3036', roughness: 0.38, metalness: 0.85 });
  const polymer = new THREE.MeshStandardMaterial({ color: '#1b1d21', roughness: 0.7, metalness: 0.1 });
  const tan = new THREE.MeshStandardMaterial({ color: '#b08a5a', roughness: 0.6, metalness: 0.2 });
  const orange = new THREE.MeshStandardMaterial({ color: '#ff6b2c', roughness: 0.45, metalness: 0.3 });
  const glove = new THREE.MeshStandardMaterial({ color: '#3a3f37', roughness: 0.85 });
  const sleeve = new THREE.MeshStandardMaterial({ color: '#d8d2c6', roughness: 0.8 });
  const glow = new THREE.MeshStandardMaterial({ color: '#7ff6ff', emissive: '#3ce8ff', emissiveIntensity: 2.5 });

  const rig = new THREE.Group();
  const gun = new THREE.Group();
  rig.add(gun);
  const box = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); gun.add(b); return b; };
  // receiver & body (gun points down -Z)
  box(0.075, 0.09, 0.42, gunmetal, 0, 0, 0);
  box(0.08, 0.05, 0.3, tan, 0, -0.045, -0.12);                       // lower handguard
  box(0.082, 0.012, 0.32, orange, 0, 0.02, -0.12);                   // stripe
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.28, 12), gunmetal); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.012, -0.38); gun.add(barrel);
  const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.12, 10), polymer); shroud.rotation.x = Math.PI / 2; shroud.position.set(0, 0.012, -0.5); gun.add(shroud);
  for (let k = 0; k < 4; k++) box(0.084, 0.006, 0.02, polymer, 0, 0.0, -0.22 - k * 0.04); // vents
  const mag = box(0.05, 0.16, 0.07, polymer, 0, -0.12, 0.02); mag.rotation.x = 0.18;
  box(0.045, 0.12, 0.05, polymer, 0, -0.1, 0.15).rotation.x = -0.35;  // grip
  box(0.06, 0.08, 0.18, polymer, 0, -0.02, 0.29);                    // stock
  box(0.05, 0.11, 0.04, tan, 0, -0.03, 0.39);                        // butt
  box(0.02, 0.012, 0.26, gunmetal, 0, 0.052, -0.02);                 // rail
  // holo sight
  box(0.05, 0.012, 0.06, gunmetal, 0, 0.064, 0.02);
  const sightFrame = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.004, 6, 4), gunmetal); sightFrame.rotation.z = Math.PI / 4; sightFrame.position.set(0, 0.092, 0.02); gun.add(sightFrame);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0025, 8, 6), new THREE.MeshBasicMaterial({ color: '#ff2a2a' })); dot.position.set(0, 0.092, 0.0); gun.add(dot);
  // ammo glow strip
  const ammoBar = box(0.004, 0.012, 0.12, glow, 0.04, 0.02, 0.06);
  // hands + forearms
  const hand = (x: number, y: number, z: number, rx: number) => {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.1), glove); h.position.set(x, y, z); h.rotation.x = rx; gun.add(h);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.35, 10), sleeve); arm.rotation.x = Math.PI / 2 - 0.35; arm.position.set(x + (x > 0 ? 0.03 : -0.02), y - 0.08, z + 0.2); gun.add(arm);
  };
  hand(0.0, -0.075, 0.15, -0.35);
  hand(-0.035, -0.06, -0.18, 0);

  // muzzle flash
  const flashTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!;
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,230,1)'); g.addColorStop(0.25, 'rgba(255,200,90,0.9)'); g.addColorStop(1, 'rgba(255,120,20,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    x.strokeStyle = 'rgba(255,230,160,0.9)'; x.lineWidth = 3;
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; x.beginPath(); x.moveTo(32, 32); x.lineTo(32 + Math.cos(a) * 30, 32 + Math.sin(a) * 30); x.stroke(); }
    return new THREE.CanvasTexture(c);
  })();
  const flash = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), new THREE.MeshBasicMaterial({ map: flashTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  flash.position.set(0, 0.012, -0.58); flash.visible = false; gun.add(flash);
  const flashLight = new THREE.PointLight('#ffb050', 0, 3); flashLight.position.set(0, 0.02, -0.6); gun.add(flashLight);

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
