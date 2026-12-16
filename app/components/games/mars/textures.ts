import * as THREE from 'three';

// PBR texture sets baked by scripts/mars-textures.py into /public/textures/mars.
// Each set has _col (sRGB colour), _nrm (OpenGL normal) and _orm (R = AO, G = roughness, B = metalness).
const BASE = '/textures/mars/';
const loader = typeof window !== 'undefined' ? new THREE.TextureLoader() : null;
const cache = new Map<string, THREE.Texture>();

function load(file: string, srgb: boolean) {
  let t = cache.get(file);
  if (!t) {
    t = loader!.load(BASE + file);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8;
    cache.set(file, t);
  }
  return t;
}

export type PbrSet = 'mars_ground' | 'rock' | 'hull' | 'steel' | 'wood' | 'alien' | 'fabric';

/** Returns a fresh set of textures (sharing the same image) with its own repeat. */
export function pbr(set: PbrSet, repeatX = 1, repeatY = repeatX, opts: { normal?: boolean; orm?: boolean } = {}) {
  const mk = (file: string, srgb: boolean) => {
    const t = load(file, srgb).clone();
    t.repeat.set(repeatX, repeatY);
    t.needsUpdate = true;
    return t;
  };
  const out: { map: THREE.Texture; normalMap?: THREE.Texture; roughnessMap?: THREE.Texture; metalnessMap?: THREE.Texture; aoMap?: THREE.Texture } = { map: mk(`${set}_col.jpg`, true) };
  if (opts.normal !== false) out.normalMap = mk(`${set}_nrm.jpg`, false);
  if (opts.orm !== false) { const orm = mk(`${set}_orm.jpg`, false); out.roughnessMap = out.metalnessMap = out.aoMap = orm; }
  return out;
}

export function emissiveTex(file: string, repeatX = 1, repeatY = repeatX) {
  const t = load(file, true).clone();
  t.repeat.set(repeatX, repeatY);
  t.needsUpdate = true;
  return t;
}

/** Rescale a geometry's UVs so one texture tile covers `metres` world units (for primitives with 0..1 UVs). */
export function uvScale<T extends THREE.BufferGeometry>(g: T, su: number, sv = su): T {
  const uv = g.attributes.uv as THREE.BufferAttribute | undefined;
  if (uv) { for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); uv.needsUpdate = true; }
  return g;
}
