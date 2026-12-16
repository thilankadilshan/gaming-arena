import * as THREE from 'three';
import { pbr } from './textures';

export type AlienKind = 'crawler' | 'stalker' | 'brute';

export interface AlienModel {
  root: THREE.Group;
  hitMeshes: THREE.Mesh[];
  animate: (walk: number, speed: number, attack: number, dt: number) => void;
  materials: THREE.MeshStandardMaterial[];
  height: number;
}

export const ALIEN_STATS: Record<AlienKind, { hp: number; speed: number; radius: number; damage: number; points: number; range: number }> = {
  crawler: { hp: 60, speed: 5.4, radius: 0.8, damage: 9, points: 100, range: 1.9 },
  stalker: { hp: 110, speed: 3.6, radius: 0.7, damage: 12, points: 200, range: 26 },
  brute: { hp: 900, speed: 2.5, radius: 1.6, damage: 28, points: 1000, range: 3.2 },
};

// wet, bumpy organic skin: cellular normal map + clearcoat sheen
const skin = (color: string, emissive = '#000000', ei = 0) => {
  const t = pbr('alien', 2, 2, { orm: false });
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, metalness: 0.05, emissive, emissiveIntensity: ei, normalMap: t.normalMap, clearcoat: 0.6, clearcoatRoughness: 0.25 });
  m.normalScale.set(0.8, 0.8);
  return m;
};

function eye(r: number, color: string) {
  return new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 3.5 }));
}

function limb(r1: number, r2: number, len: number, mat: THREE.Material) {
  // cylinder pivoting at its top
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, len, 14), mat);
  m.position.y = -len / 2;
  g.add(m);
  return { g, m };
}

export function makeAlien(kind: AlienKind): AlienModel {
  const root = new THREE.Group();
  const hit: THREE.Mesh[] = [];
  const mats: THREE.MeshStandardMaterial[] = [];
  const reg = <T extends THREE.Mesh>(m: T, head = false) => { m.userData.head = head; hit.push(m); m.castShadow = true; return m; };

  if (kind === 'crawler') {
    const body = skin('#4e5a2c', '#1a2a08', 0.3), shell = skin('#3a1f45'), legM = skin('#2e2a1c');
    mats.push(body, shell, legM);
    const torso = reg(new THREE.Mesh(new THREE.SphereGeometry(0.7, 16, 12), body));
    torso.scale.set(1.1, 0.65, 1.5); torso.position.y = 0.75; root.add(torso);
    const back = new THREE.Mesh(new THREE.SphereGeometry(0.72, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), shell);
    back.scale.set(1.15, 0.8, 1.55); back.position.y = 0.8; root.add(back); back.castShadow = true; hit.push(back); back.userData.head = false;
    for (let k = 0; k < 4; k++) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.55, 6), shell);
      sp.position.set(0, 1.25, -0.5 + k * 0.33); sp.rotation.x = -0.4; root.add(sp);
    }
    const head = reg(new THREE.Mesh(new THREE.SphereGeometry(0.38, 14, 10), body), true);
    head.scale.set(1, 0.8, 1.1); head.position.set(0, 0.8, 1.05); root.add(head);
    for (const [x, y] of [[-0.15, 0.9], [0.15, 0.9], [-0.25, 0.8], [0.25, 0.8]]) { const e = eye(0.06, '#ff3df0'); e.position.set(x, y, 1.38); root.add(e); }
    // mandibles
    for (const s of [-1, 1]) { const md = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.4, 5), legM); md.position.set(s * 0.18, 0.62, 1.4); md.rotation.x = Math.PI / 2 + 0.3; md.rotation.z = s * 0.4; root.add(md); }
    const legs: { g: THREE.Group; side: number; phase: number }[] = [];
    for (let k = 0; k < 3; k++) for (const side of [-1, 1]) {
      const { g } = limb(0.07, 0.03, 1.1, legM);
      g.position.set(side * 0.6, 0.85, -0.5 + k * 0.5);
      g.rotation.z = side * 1.0; root.add(g);
      legs.push({ g, side, phase: k * 2.1 + (side > 0 ? Math.PI : 0) });
    }
    return {
      root, hitMeshes: hit, materials: mats, height: 1.2,
      animate: (w) => {
        for (const l of legs) { l.g.rotation.x = Math.sin(w * 2 + l.phase) * 0.6; l.g.rotation.z = l.side * (1.0 + Math.max(0, Math.cos(w * 2 + l.phase)) * 0.35); }
        torso.position.y = 0.75 + Math.abs(Math.sin(w * 2)) * 0.06;
      },
    };
  }

  if (kind === 'stalker') {
    const body = skin('#6b4f7d', '#2a0f3a', 0.35), dark = skin('#2a1834'), bone = skin('#c9b9a0');
    mats.push(body, dark, bone);
    const hips = new THREE.Group(); hips.position.y = 1.15; root.add(hips);
    const torso = reg(new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.75, 6, 12), body));
    torso.position.y = 0.6; torso.rotation.x = 0.25; hips.add(torso);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.35, 8), body); neck.position.set(0, 1.15, 0.18); neck.rotation.x = 0.6; hips.add(neck);
    const head = reg(new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 10), body), true);
    head.scale.set(0.85, 0.9, 1.6); head.position.set(0, 1.32, 0.38); hips.add(head);
    const crest = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.7, 8), dark); crest.position.set(0, 1.42, 0.0); crest.rotation.x = -1.9; hips.add(crest);
    for (const s of [-1, 1]) { const e = eye(0.05, '#3dff8a'); e.scale.set(1.6, 0.6, 1); e.position.set(s * 0.12, 1.36, 0.72); hips.add(e); }
    for (let k = 0; k < 5; k++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.3, 5), bone); sp.position.set(0, 0.9 - k * 0.18, -0.3); sp.rotation.x = -1.1; hips.add(sp); }
    const legs: THREE.Group[] = [], shins: THREE.Group[] = [];
    for (const s of [-1, 1]) {
      const thigh = limb(0.11, 0.08, 0.62, dark); thigh.g.position.set(s * 0.2, 0, 0); hips.add(thigh.g); legs.push(thigh.g);
      const shin = limb(0.07, 0.05, 0.62, dark); shin.g.position.y = -0.62; thigh.g.add(shin.g); shins.push(shin.g);
      const foot = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.3, 5), bone); foot.position.set(0, -0.62, 0.1); foot.rotation.x = Math.PI / 2; shin.g.add(foot);
    }
    const arms: THREE.Group[] = [];
    for (const s of [-1, 1]) {
      const up = limb(0.08, 0.06, 0.7, body); up.g.position.set(s * 0.38, 1.0, 0.1); up.g.rotation.z = s * 0.35; hips.add(up.g); arms.push(up.g);
      const fore = limb(0.06, 0.04, 0.7, body); fore.g.position.y = -0.7; up.g.add(fore.g); fore.g.rotation.x = -0.6;
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.32, 5), bone); claw.position.y = -0.72; claw.rotation.x = Math.PI; fore.g.add(claw);
    }
    const vein = new THREE.MeshStandardMaterial({ color: '#7dffb0', emissive: '#30ff90', emissiveIntensity: 2.5 });
    for (let k = 0; k < 6; k++) { const v = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 4), vein); v.position.set((k % 2 ? 1 : -1) * 0.17, 0.35 + k * 0.13, -0.18 + k * 0.02); hips.add(v); }
    root.scale.setScalar(1.15);
    // acid sac (glows when about to shoot)
    const sac = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), new THREE.MeshStandardMaterial({ color: '#7dff5a', emissive: '#4dff2a', emissiveIntensity: 1 }));
    sac.position.set(0, 0.85, 0.42); hips.add(sac);
    return {
      root, hitMeshes: hit, materials: mats, height: 3.0,
      animate: (w, sp, attack) => {
        const a = Math.min(1, sp);
        legs[0].rotation.x = Math.sin(w) * 0.7 * a; legs[1].rotation.x = -Math.sin(w) * 0.7 * a;
        shins[0].rotation.x = 0.5 + Math.max(0, -Math.sin(w)) * 0.8 * a; shins[1].rotation.x = 0.5 + Math.max(0, Math.sin(w)) * 0.8 * a;
        hips.position.y = 1.15 - 0.1 + Math.abs(Math.cos(w)) * 0.08 * a;
        arms[0].rotation.x = -Math.sin(w) * 0.5 * a - attack * 1.4; arms[1].rotation.x = Math.sin(w) * 0.5 * a - attack * 1.4;
        (sac.material as THREE.MeshStandardMaterial).emissiveIntensity = 1 + attack * 6;
      },
    };
  }

  // brute
  const body = skin('#5a3a2a', '#2a0a00', 0.25), armor = new THREE.MeshStandardMaterial({ color: '#3d4048', roughness: 0.35, metalness: 0.85 }), dark = skin('#2b1a14');
  mats.push(body, armor, dark);
  const hips = new THREE.Group(); hips.position.y = 1.6; root.add(hips);
  const torso = reg(new THREE.Mesh(new THREE.SphereGeometry(1.0, 18, 14), body)); torso.scale.set(1.25, 1.1, 0.9); torso.position.y = 1.0; hips.add(torso);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.0, 0.3), armor); plate.position.set(0, 1.2, 0.75); plate.rotation.x = -0.15; hips.add(plate); hit.push(plate); plate.userData.head = false; plate.castShadow = true;
  const hot = new THREE.MeshStandardMaterial({ color: '#ff8a3d', emissive: '#ff5a10', emissiveIntensity: 2.8 });
  for (const y of [1.0, 1.4]) { const bar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.05, 0.05), hot); bar.position.set(0, y, 0.92); hips.add(bar); }
  for (let k = 0; k < 4; k++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.8, 6), dark); sp.position.set((k % 2 ? 0.4 : -0.4), 1.5 + (k > 1 ? 0.4 : 0), -0.7); sp.rotation.x = -1.0; hips.add(sp); }
  for (const s of [-1, 1]) { const pad = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), armor); pad.position.set(s * 1.25, 1.65, 0); pad.rotation.z = -s * 0.4; hips.add(pad); }
  const head = reg(new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 10), body), true); head.position.set(0, 2.15, 0.45); hips.add(head);
  for (const s of [-1, 1]) { const e = eye(0.09, '#ff3020'); e.position.set(s * 0.16, 2.2, 0.82); hips.add(e); const horn = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.6, 6), dark); horn.position.set(s * 0.3, 2.5, 0.3); horn.rotation.z = -s * 0.5; hips.add(horn); }
  const legs: THREE.Group[] = [];
  for (const s of [-1, 1]) { const l = limb(0.3, 0.22, 1.6, dark); l.g.position.set(s * 0.6, 0.1, 0); hips.add(l.g); legs.push(l.g); }
  const arms: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const a = limb(0.28, 0.35, 1.8, body); a.g.position.set(s * 1.4, 1.5, 0.1); hips.add(a.g); arms.push(a.g);
    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), armor); fist.position.y = -1.9; a.g.add(fist);
  }
  return {
    root, hitMeshes: hit, materials: mats, height: 4,
    animate: (w, sp, attack) => {
      const a = Math.min(1, sp);
      legs[0].rotation.x = Math.sin(w * 0.8) * 0.45 * a; legs[1].rotation.x = -Math.sin(w * 0.8) * 0.45 * a;
      hips.position.y = 1.6 + Math.abs(Math.sin(w * 0.8)) * 0.1 * a;
      hips.rotation.z = Math.sin(w * 0.8) * 0.05 * a;
      arms[0].rotation.x = -Math.sin(w * 0.8) * 0.4 * a - attack * 2.2; arms[1].rotation.x = Math.sin(w * 0.8) * 0.4 * a - attack * 2.2;
    },
  };
}
