# Usage: python scripts/mars-textures.py public/textures/mars   (needs numpy + opencv-python)
"""Bake tileable PBR textures for Mission Mars.
Outputs <name>_col.jpg, <name>_nrm.jpg, <name>_rgh.jpg (roughness in G channel, AO in R, metal in B for some).
All noise is spectral (FFT) so every map tiles seamlessly."""
import numpy as np, cv2, os, sys

OUT = sys.argv[1] if len(sys.argv) > 1 else 'out'
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)


def spectral(n, m=None, beta=2.0, lo=1.0, hi=None, seed=None, aniso=(1.0, 1.0)):
    """Tileable fractal noise in [0,1] (power spectrum ~ 1/f^beta)."""
    m = m or n
    r = np.random.default_rng(seed) if seed is not None else rng
    fy = np.fft.fftfreq(n)[:, None] * n * aniso[1]
    fx = np.fft.fftfreq(m)[None, :] * m * aniso[0]
    f = np.sqrt(fx * fx + fy * fy)
    f[0, 0] = 1
    amp = 1.0 / f ** (beta / 2)
    amp[f < lo] = 0
    if hi:
        amp *= np.exp(-(f / hi) ** 2)
    ph = r.uniform(0, 2 * np.pi, (n, m))
    z = np.real(np.fft.ifft2(amp * np.exp(1j * ph)))
    z -= z.min(); z /= z.max() + 1e-9
    return z.astype(np.float32)


def worley(n, cells, seed=0, m=None):
    """Tileable F1/F2 cellular noise."""
    # jittered grid: one feature point per cell, ~`cells` cells total; only 3x3 neighbours checked
    m = m or n
    g = max(2, int(round(np.sqrt(cells))))
    r = np.random.default_rng(seed)
    jit = r.uniform(0.1, 0.9, (g, g, 2)).astype(np.float32)
    cw, ch = m / g, n / g
    yy, xx = np.mgrid[0:n, 0:m].astype(np.float32)
    cx = (xx // cw).astype(np.int32); cy = (yy // ch).astype(np.int32)
    f1 = np.full((n, m), 1e9, np.float32); f2 = f1.copy(); idx = np.zeros((n, m), np.int32)
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            nx, ny = cx + ox, cy + oy
            wx, wy = nx % g, ny % g
            px = (nx + jit[wy, wx, 0]) * cw; py = (ny + jit[wy, wx, 1]) * ch
            d = np.hypot(xx - px, yy - py)
            closer = d < f1
            f2 = np.where(closer, f1, np.minimum(f2, d))
            idx = np.where(closer, wy * g + wx, idx)
            f1 = np.minimum(f1, d)
    return f1, f2, idx


def normal_from_height(h, strength):
    # wrap-around gradients keep tiling
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    nz = np.ones_like(h)
    l = np.sqrt(dx * dx + dy * dy + 1)
    nrm = np.stack([-dx / l, dy / l, nz / l], -1)  # OpenGL convention (+Y up)
    return ((nrm * 0.5 + 0.5) * 255).clip(0, 255).astype(np.uint8)


def save(name, col=None, nrm=None, rgh=None, q=88):
    if col is not None:
        cv2.imwrite(f'{OUT}/{name}_col.jpg', cv2.cvtColor((col.clip(0, 1) * 255).astype(np.uint8), cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, q])
    if nrm is not None:
        cv2.imwrite(f'{OUT}/{name}_nrm.jpg', cv2.cvtColor(nrm, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 92])
    if rgh is not None:  # packed ORM: R=AO, G=roughness, B=metalness (glTF convention, three.js reads G/B)
        cv2.imwrite(f'{OUT}/{name}_orm.jpg', cv2.cvtColor((rgh.clip(0, 1) * 255).astype(np.uint8), cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 90])


def lerp(a, b, t):
    return a + (b - a) * t[..., None]


def C(hexs):
    hexs = hexs.lstrip('#')
    return np.array([int(hexs[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32) ** 2.2  # to linear


def to_srgb(lin):
    return np.clip(lin, 0, 1) ** (1 / 2.2)


# ---------------------------------------------------------------- Mars ground
def mars_ground(N=1024):
    base = spectral(N, beta=2.2, lo=2, seed=1)
    fine = spectral(N, beta=1.2, lo=40, seed=2)
    ripples_n = spectral(N, beta=2.0, lo=3, seed=3)
    # wind ripples: sine bands warped by noise
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / N
    rip = np.sin((yy * 22 + xx * 5 + ripples_n * 3.0) * 2 * np.pi) * 0.5 + 0.5
    rip = rip ** 3
    # pebbles: worley blobs
    f1, f2, idx = worley(N, 900, seed=4)
    peb_r = 2.0 + (idx % 7) * 0.9
    peb = np.clip(1 - f1 / peb_r, 0, 1)
    peb_mask = ((idx.astype(np.int64) * 2654435761) % 100 < 55).astype(np.float32)  # only some cells get a pebble
    peb = np.sqrt(peb) * peb_mask
    big1, _, bidx = worley(N, 70, seed=5)
    big = np.clip(1 - big1 / (6 + (bidx % 5) * 2.5), 0, 1)
    big = np.sqrt(big) * ((bidx.astype(np.int64) * 40503) % 100 < 45)
    stones = np.maximum(peb * 0.6, big)
    h = base * 0.35 + rip * 0.08 * (1 - stones) + fine * 0.12 + stones * 0.55
    # colour (sRGB space then convert)
    dust = C('#c0673a'); dark = C('#7a3320'); light = C('#d99363'); rock = C('#6e3422'); rock2 = C('#a3603d')
    col = lerp(dark, dust, np.clip(base * 1.4 - 0.1, 0, 1))
    col = lerp(col, light, np.clip(rip * 0.35 + fine * 0.3 - 0.15, 0, 1))
    stone_col = lerp(rock, rock2, np.clip(spectral(N, beta=1.0, lo=10, seed=6) * 0.6 + stones * 0.6, 0, 1))
    col = lerp(col, stone_col, np.clip(stones * 2.2, 0, 1))
    col *= (0.82 + 0.3 * fine)[..., None]
    # small AO in crevices around stones
    ao = 1 - np.clip(cv2.GaussianBlur(stones, (0, 0), 3) - stones, 0, 1) * 1.5
    col *= ao[..., None]
    rgh = np.stack([ao, 0.92 - stones * 0.18 + fine * 0.06, np.zeros_like(h)], -1)
    save('mars_ground', to_srgb(col), normal_from_height(h, 6.0), rgh)


# ---------------------------------------------------------------- Rock (layered basalt)
def rock(N=512):
    warp = spectral(N, beta=2.0, lo=1, seed=11)
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / N
    strata = np.sin((yy * 9 + warp * 2.2) * 2 * np.pi) * 0.5 + 0.5
    cr1, cr2, _ = worley(N, 22, seed=12)
    wx = (spectral(N, beta=2.2, lo=2, seed=15) - 0.5) * 60; wy = (spectral(N, beta=2.2, lo=2, seed=16) - 0.5) * 60
    gy, gx = np.mgrid[0:N, 0:N].astype(np.float32)
    mx = ((gx + wx) % N).astype(np.float32); my = ((gy + wy) % N).astype(np.float32)
    cr1 = cv2.remap(cr1, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP); cr2 = cv2.remap(cr2, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
    cracks = np.clip((cr2 - cr1) / 2.0, 0, 1) * 0.6 + 0.4
    rough = spectral(N, beta=1.6, lo=4, seed=13)
    pits = spectral(N, beta=0.8, lo=60, seed=14)
    h = rough * 0.6 + strata * 0.15 + cracks * 0.25 - (pits > 0.78) * 0.15
    col = lerp(C('#4a2418'), C('#8e4c30'), np.clip(rough * 1.2 + strata * 0.25 - 0.2, 0, 1))
    col = lerp(col, C('#b4734a'), np.clip((pits - 0.55) * 2.5, 0, 1) * 0.5)  # dust in pits
    col *= (0.55 + 0.45 * cracks)[..., None]
    ao = 0.6 + 0.4 * cracks
    rgh = np.stack([ao, 0.86 + rough * 0.1, np.zeros_like(h)], -1)
    save('rock', to_srgb(col), normal_from_height(h, 9.0), rgh)


# ---------------------------------------------------------------- Habitat hull panels
def hull(N=1024):
    col = np.ones((N, N, 3), np.float32) * C('#dcd6cc')
    h = np.zeros((N, N), np.float32)
    # panel grid with uneven sizes
    rows = [0, 256, 512, 768, N]
    seams = np.zeros((N, N), np.float32)
    for y in rows:
        seams[max(0, y - 2):y + 2, :] = 1
    for i in range(4):
        cols = [0, 341, 682, N] if i % 2 == 0 else [0, 170, 512, 853, N]
        for x in cols:
            seams[rows[i]:rows[i + 1], max(0, x - 2):x + 2] = 1
    seams[:, :2] = seams[:, -2:] = seams[:2, :] = seams[-2:, :] = 1
    seams_b = cv2.GaussianBlur(seams, (0, 0), 1.2)
    # slightly different tint per panel
    tint = spectral(N, beta=3.0, lo=1, seed=21)
    col *= (0.93 + 0.1 * tint)[..., None]
    # rivets along seams
    riv = np.zeros((N, N), np.float32)
    for y in rows[:-1]:
        for x in range(24, N, 32):
            cv2.circle(riv, (x, y + 12), 3, 1.0, -1, cv2.LINE_AA)
            cv2.circle(riv, (x, (y + 256 - 12) % N), 3, 1.0, -1, cv2.LINE_AA)
    riv = cv2.GaussianBlur(riv, (0, 0), 0.8)
    # access hatch + vent
    hatch = np.zeros((N, N), np.float32)
    cv2.rectangle(hatch, (420, 560), (600, 720), 1.0, 3, cv2.LINE_AA)
    for k in range(8):
        cv2.line(hatch, (120, 300 + k * 14), (300, 300 + k * 14), 1.0, 4, cv2.LINE_AA)
    hatch = cv2.GaussianBlur(hatch, (0, 0), 1.0)
    # warning stripes on one panel
    yy, xx = np.mgrid[0:N, 0:N]
    stripe_zone = (yy > 780) & (yy < 830) & (xx > 180) & (xx < 500)
    stripes = ((xx + yy) // 18 % 2 == 0) & stripe_zone
    col[stripes] = C('#e0a020')
    col[stripe_zone & ~stripes] = C('#222222')
    # dust & rust streaks running down (vertical anisotropic noise)
    streak = spectral(N, beta=2.0, lo=2, seed=22, aniso=(1.0, 12.0))
    dirt = spectral(N, beta=1.8, lo=3, seed=23)
    dmask = np.clip((dirt * 0.7 + streak * 0.6 - 0.55) * 2.2, 0, 1)
    col = lerp(col, C('#b86a3e'), dmask * 0.55)
    # scuffs
    scuff = spectral(N, beta=0.6, lo=80, seed=24)
    col *= (1 - np.clip((scuff - 0.8) * 3, 0, 0.25))[..., None]
    col *= (1 - seams_b * 0.55)[..., None]
    h = -seams_b * 1.0 + riv * 0.6 - hatch * 0.5 + scuff * 0.03 + tint * 0.1
    ao = 1 - seams_b * 0.5 - hatch * 0.25
    rgh = np.stack([ao, 0.55 + dmask * 0.35 + scuff * 0.08, np.zeros_like(h) + 0.05], -1)
    save('hull', to_srgb(col), normal_from_height(h, 3.5), rgh)


# ---------------------------------------------------------------- Rifle steel (black oxide, worn)
def steel(N=512):
    grain = spectral(N, beta=1.0, lo=30, seed=31, aniso=(20.0, 1.0))  # brushed along U
    blotch = spectral(N, beta=2.4, lo=2, seed=32)
    scratch = np.zeros((N, N), np.float32)
    r = np.random.default_rng(33)
    for _ in range(90):
        x, y = r.uniform(0, N, 2); a = r.normal(0, 0.35); L = r.uniform(8, 70)
        L *= 0.5; x2, y2 = x + np.cos(a) * L, y + np.sin(a) * L
        cv2.line(scratch, (int(x), int(y)), (int(x2), int(y2)), float(r.uniform(0.15, 0.5)), 1, cv2.LINE_AA)
    scratch = np.maximum(scratch, np.roll(np.roll(scratch, N // 2, 0), N // 2, 1) * 0.6)
    wear = np.clip((blotch - 0.74) * 4.0, 0, 1)  # bare metal patches
    base = C('#34353a') * (0.85 + 0.3 * grain)[..., None]
    bare = C('#6d6c69') * (0.8 + 0.4 * grain)[..., None]
    col = lerp(base, bare, np.clip(wear * 0.7 + scratch * 0.8, 0, 1))
    col = lerp(col, C('#5a2a16'), np.clip((spectral(N, beta=1.5, lo=6, seed=34) - 0.75) * 3, 0, 1) * 0.45)  # light rust
    h = grain * 0.15 - scratch * 0.5 + blotch * 0.1
    rgh_v = 0.48 - wear * 0.18 - scratch * 0.15 + grain * 0.12
    rgh = np.stack([np.ones_like(h), rgh_v, 0.35 + wear * 0.6 + scratch * 0.3], -1)
    save('steel', to_srgb(col), normal_from_height(h, 2.5), rgh)


# ---------------------------------------------------------------- AK wood (laminated birch, red-brown varnish)
def wood(W=1024, H=256):
    # grain runs along U (long axis of stock/handguard)
    n1 = spectral(H, W, beta=2.2, lo=1, seed=41, aniso=(14.0, 1.0))
    n2 = spectral(H, W, beta=1.4, lo=8, seed=42, aniso=(20.0, 1.0))
    yy = np.mgrid[0:H, 0:W][0].astype(np.float32) / H
    rings = np.sin((yy * 7 + n1 * 3.0) * 2 * np.pi) * 0.5 + 0.5
    rings = rings ** 3.0
    pores = spectral(H, W, beta=0.4, lo=60, seed=43, aniso=(6.0, 1.0))
    pores = np.clip((pores - 0.62) * 4, 0, 1)
    light = C('#a1502a'); dark = C('#4a170b'); mid = C('#7a3016')
    col = lerp(light, dark, rings * 0.75)
    col = lerp(col, mid, np.clip(n2 * 1.1 - 0.35, 0, 1) * 0.5)
    col *= (1 - pores * 0.35)[..., None]
    # handling wear: lighter rubbed patches
    rub = spectral(H, W, beta=2.6, lo=1, seed=44)
    col = lerp(col, C('#b8693a'), np.clip((rub - 0.7) * 2.5, 0, 1) * 0.5)
    dent = spectral(H, W, beta=0.5, lo=70, seed=45)
    h = rings * 0.08 - pores * 0.35 - np.clip((dent - 0.85) * 4, 0, 1) * 0.6
    rgh = np.stack([np.ones_like(h), 0.36 + pores * 0.3 + n2 * 0.1 + np.clip((rub - 0.7) * 2, 0, 0.2), np.zeros_like(h)], -1)
    save('wood', to_srgb(col), normal_from_height(h, 3.0), rgh)


# ---------------------------------------------------------------- Alien carapace / obsidian
def alien_stone(N=512):
    f1, f2, _ = worley(N, 120, seed=51)
    edge = np.clip((f2 - f1) / 5.0, 0, 1)
    n = spectral(N, beta=1.8, lo=2, seed=52)
    h = edge * 0.7 + n * 0.3
    col = lerp(C('#140c1c'), C('#3d2650'), n)
    col *= (0.5 + 0.5 * edge)[..., None]
    veins = 1 - np.clip(edge * 6, 0, 1)
    emis = (veins * 255).astype(np.uint8)
    cv2.imwrite(f'{OUT}/alien_emis.jpg', emis, [cv2.IMWRITE_JPEG_QUALITY, 85])
    rgh = np.stack([0.5 + 0.5 * edge, 0.25 + n * 0.25 + veins * 0.3, np.full_like(h, 0.5)], -1)
    save('alien', to_srgb(col), normal_from_height(h, 5.0), rgh)


if __name__ == '__main__':
    for f in (mars_ground, rock, hull, steel, wood, alien_stone):
        f(); print('done', f.__name__, flush=True)


# ---------------------------------------------------------------- Fabric (ripstop sleeves)
def fabric(N=512):
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    weave = (np.sin(xx / N * 2 * np.pi * 96) * np.sin(yy / N * 2 * np.pi * 96)) * 0.5 + 0.5
    rip = ((xx % 32) < 2) | ((yy % 32) < 2)
    folds = spectral(N, beta=2.6, lo=1, seed=61)
    h = weave * 0.25 + rip * 0.4 + folds * 0.8
    col = np.ones((N, N, 3), np.float32) * C('#8a7d5e')
    col *= (0.8 + 0.25 * folds + 0.08 * weave)[..., None]
    dirt = spectral(N, beta=1.8, lo=2, seed=62)
    col = lerp(col, C('#a0583a'), np.clip((dirt - 0.6) * 2.5, 0, 1) * 0.5)
    rgh = np.stack([0.7 + 0.3 * folds, np.full_like(h, 0.92), np.zeros_like(h)], -1)
    save('fabric', to_srgb(col), normal_from_height(h, 2.0), rgh)

fabric()
