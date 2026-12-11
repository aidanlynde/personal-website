#!/usr/bin/env python3
"""Bake the /journey runtime assets from the handoff package.

    python3 -I journey-tools/bake.py            # from the repo root; ~3-5 min on 4 CPUs

Inputs (git-ignored, from journey-handoff.zip):
    journey-handoff/reference/prototype/web/{data,plates}/   prototype tiles, trail, cloud plates
    journey-handoff/reference/aidan_cutout.png
    journey-tools/cache/Copernicus_DSM_COG_10_*.tif          downloaded on first run (free, AWS open data)
    journey-handoff/data/swisstopo/full_area_swissalti3d_0.5m.csv   which 1 km tiles have real swissALTI3D

Outputs (small, committed) in public/journey/:
    route.json            camera, georef, sun, tile rects, trail, stops, clouds, trees
    h_<tile>[_lo].png     heights, 16 bit packed in R (high byte) and G (low byte): h = (R*256+G)/16 - 1800 m
                          (local frame: y up, lake surface = 0; x/z as in the prototype's tiles.json)
    m_<tile>.png          masks (RGB, no alpha): R ambient occlusion, G sun visibility (baked cast shadow),
                          B forest (far tile) or lake (near tile)
    cloud_<n>.png         cut-paper cloud silhouettes: L = underside shade, A = coverage
    figure.png            Aidan as a two-ink print: R orange plate, G blue plate, A coverage

Real data only. The prototype's far/horn tiles contain procedural terrain wherever swissALTI3D had no data
(mostly Italy and beyond the downloaded area); those texels are replaced with Copernicus GLO-30.
"""
import json, os, re, sys, time, urllib.request
import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
PROTO = os.path.join(ROOT, 'journey-handoff/reference/prototype/web')
CACHE = os.path.join(ROOT, 'journey-tools/cache')
OUT = os.path.join(ROOT, 'public/journey')
COP_TILES = ['N45_00_E007_00', 'N46_00_E007_00']
H_OFF, H_SCALE = 1800.0, 16.0           # height packing
TREELINE_ABS = 2300.0                   # larch / stone pine upper limit around Zermatt
N_TREES = 420
# outer ring: coarse real terrain out to the horizon seen from the summit (Copernicus GLO-90), under the far tile
OUTER = {'minX': -50000, 'maxX': 50000, 'minZ': -65000, 'maxZ': 35000, 'w': 450, 'h': 450}
OUTER_PACK = {'offset': 3800.0, 'scale': 8.0}   # lowlands down to Lago Maggiore need more range than the main packing
EARTH_K = (1 - 0.13) / (2 * 6371000.0)          # curvature drop d^2 * K, with standard refraction

t_start = time.time()
def log(*a):
    print(f'[{time.time() - t_start:6.1f}s]', *a, flush=True)


# ---------------------------------------------------------------- inputs
TJ = json.load(open(os.path.join(PROTO, 'data/tiles.json')))
TR = json.load(open(os.path.join(PROTO, 'data/trail.json')))
CL = json.load(open(os.path.join(PROTO, 'plates/clouds.json')))['clouds']
G = TJ['georef']
YAW = np.radians(G['yawDeg_from_north'])
LAKE_ABS = G['lakeLevel_elev_m']
SUN = np.array(TJ['sunDir'], np.float64); SUN /= np.linalg.norm(SUN)


def decode_rgb(path):
    a = np.asarray(Image.open(path).convert('RGB')).astype(np.int64)
    return ((a[..., 0] * 65536 + a[..., 1] * 256 + a[..., 2]) / 100 - 1000).astype(np.float32)


def grid(info, w, h):
    x = info['minX'] + (np.arange(w) + 0.5) * (info['maxX'] - info['minX']) / w
    z = info['minZ'] + (np.arange(h) + 0.5) * (info['maxZ'] - info['minZ']) / h
    return np.meshgrid(x.astype(np.float64), z.astype(np.float64))


def to_lv95(X, Z):
    return G['C0_E'] + X * np.cos(YAW) - Z * np.sin(YAW), G['C0_N'] - X * np.sin(YAW) - Z * np.cos(YAW)


def bilinear(A, fx, fz):
    """A sampled at fractional pixel coords (pixel centres at integers), clamped."""
    h, w = A.shape
    fx = np.clip(fx, 0, w - 1.001); fz = np.clip(fz, 0, h - 1.001)
    i = fx.astype(np.int64); j = fz.astype(np.int64); u = (fx - i).astype(np.float32); v = (fz - j).astype(np.float32)
    return (A[j, i] * (1 - u) + A[j, i + 1] * u) * (1 - v) + (A[j + 1, i] * (1 - u) + A[j + 1, i + 1] * u) * v


# ---------------------------------------------------------------- Copernicus fill
def copernicus():
    import rasterio
    from rasterio.merge import merge
    os.makedirs(CACHE, exist_ok=True)
    files = []
    for t in COP_TILES:
        f = os.path.join(CACHE, f'Copernicus_DSM_COG_10_{t}_DEM.tif')
        if not os.path.exists(f):
            url = f'https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_{t}_DEM/Copernicus_DSM_COG_10_{t}_DEM.tif'
            log('download', url); urllib.request.urlretrieve(url, f)
        files.append(rasterio.open(f))
    A, tf = merge(files); [f.close() for f in files]
    return A[0].astype(np.float32), ~tf


def outer_tile():
    """Coarse heights for the outer ring, bent by the earth's curvature as seen from the route."""
    import rasterio
    from rasterio.merge import merge
    from pyproj import Transformer
    X, Z = grid(OUTER, OUTER['w'], OUTER['h']); E, N = to_lv95(X, Z)
    lon, lat = Transformer.from_crs(2056, 4326, always_xy=True).transform(E, N)
    files = []
    for la in range(int(np.floor(lat.min())), int(np.floor(lat.max())) + 1):
        for lo in range(int(np.floor(lon.min())), int(np.floor(lon.max())) + 1):
            t = f'Copernicus_DSM_COG_30_N{la:02d}_00_E{lo:03d}_00_DEM'
            f = os.path.join(CACHE, t + '.tif')
            if not os.path.exists(f):
                url = f'https://copernicus-dem-90m.s3.amazonaws.com/{t}/{t}.tif'
                log('download', url); urllib.request.urlretrieve(url, f)
            files.append(rasterio.open(f))
    A, tf = merge(files); [f.close() for f in files]
    c, r = (~tf) * (lon, lat)
    H = bilinear(A[0].astype(np.float32), c - 0.5, r - 0.5) - LAKE_ABS
    # curvature measured from the middle of the route (between the lake and the summit)
    cx, cz = TJ['summit'][0] / 2, TJ['summit'][2] / 2
    H = H - EARTH_K * ((X - cx) ** 2 + (Z - cz) ** 2)
    return H.astype(np.float32)


def swiss_tiles():
    s = set()
    for l in open(os.path.join(ROOT, 'journey-handoff/data/swisstopo/full_area_swissalti3d_0.5m.csv')):
        m = re.search(r'_(\d{4})-(\d{4})/', l)
        if m: s.add((int(m[1]), int(m[2])))
    return s


def fix_tile(name, H, cop, inv, tiles):
    from pyproj import Transformer
    info = TJ['tiles'][name]; h, w = H.shape
    X, Z = grid(info, w, h); E, N = to_lv95(X, Z)
    lon, lat = Transformer.from_crs(2056, 4326, always_xy=True).transform(E, N)
    c, r = inv * (lon, lat)
    C = bilinear(cop, c - 0.5, r - 0.5) - LAKE_ABS
    swiss = np.vectorize(lambda e, n: (e, n) in tiles)(np.floor(E / 1000).astype(int), np.floor(N / 1000).astype(int))
    bias = float(np.median((H - C)[swiss]))
    # feather the seam over ~150 m on the Copernicus side so there is no step
    px = (info['maxX'] - info['minX']) / w
    m = Image.fromarray((swiss * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3))
    m = Image.fromarray(np.minimum(np.asarray(m), swiss * 255).astype(np.uint8))
    k = max(1, int(round(150 / px)))
    soft = np.asarray(m.filter(ImageFilter.GaussianBlur(k / 2)), np.float32) / 255
    wgt = np.where(swiss, 1.0, soft).astype(np.float32)
    out = H * wgt + (C + bias) * (1 - wgt)
    log(f'{name}: {100 * (1 - swiss.mean()):.1f}% of texels replaced with Copernicus (bias {bias:+.1f} m, '
        f'median |proto-real| there {np.median(np.abs(H - C)[~swiss]) if (~swiss).any() else 0:.0f} m)')
    return out.astype(np.float32)


# ---------------------------------------------------------------- combined height field
class Terrain:
    def __init__(self, tiles):
        self.t = tiles  # list of (name, info, H), highest priority first

    def at(self, x, z):
        out = np.full(x.shape, np.nan, np.float32)
        for name, info, H in self.t:
            h, w = H.shape
            sx = (info['maxX'] - info['minX']) / w; sz = (info['maxZ'] - info['minZ']) / h
            m = np.isnan(out) & (x > info['minX'] + sx) & (x < info['maxX'] - sx) & (z > info['minZ'] + sz) & (z < info['maxZ'] - sz)
            if m.any():
                out[m] = bilinear(H, (x[m] - info['minX']) / sx - 0.5, (z[m] - info['minZ']) / sz - 0.5)
        return np.nan_to_num(out, nan=-500.0)


def bake_shadow(T, X, Z, Y, max_d):
    lit = np.ones(X.shape, np.float32); y0 = Y + 0.6
    ts = np.geomspace(1.5, max_d, 72)
    for t in ts:
        h = T.at(X + SUN[0] * t, Z + SUN[2] * t)
        lit = np.minimum(lit, np.clip((y0 + SUN[1] * t - h) / (0.035 * t + 0.5) + 0.5, 0, 1))
    return lit


def bake_ao(T, X, Z, Y, r0, r1):
    rs = np.geomspace(r0, r1, 9); acc = np.zeros(X.shape, np.float32); nd = 12
    for k in range(nd):
        a = 2 * np.pi * (k + 0.5) / nd; dx, dz = np.cos(a), np.sin(a); best = np.zeros(X.shape, np.float32)
        for r in rs:
            h = T.at(X + dx * r, Z + dz * r)
            best = np.maximum(best, (h - Y) / np.hypot(h - Y, r))
        acc += best
    return np.clip(1 - acc / nd * 1.4, 0, 1)


def resize_f(A, w, h):
    return np.asarray(Image.fromarray(A).resize((w, h), Image.BILINEAR), np.float32)


def save_height(name, H, off=H_OFF, scale=H_SCALE):
    assert H.min() > -off and H.max() < 65535 / scale - off, (name, H.min(), H.max())
    e = np.round((H + off) * scale).astype(np.uint32)
    rgb = np.dstack([(e >> 8) & 255, e & 255, np.zeros_like(e)]).astype(np.uint8)
    p = os.path.join(OUT, f'h_{name}.png'); Image.fromarray(rgb, 'RGB').save(p, optimize=True)
    return os.path.getsize(p)


def forest_mask(H, info):
    """Forest from the real SWISSIMAGE colour in the prototype's far tile: dark, green-dominant canopy below the tree line."""
    c = np.asarray(Image.open(os.path.join(PROTO, 'data/far_color.jpg')).convert('RGB').resize(H.shape[::-1]), np.float32) / 255
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
    gy, gx = np.gradient(H, (info['maxZ'] - info['minZ']) / H.shape[0], (info['maxX'] - info['minX']) / H.shape[1])
    slope = np.hypot(gx, gy)
    alt = H + LAKE_ABS
    m = (lum < 0.22) & (g >= r * 0.98) & (g > b * 0.95) & (alt < TREELINE_ABS + 80) & (slope < 1.4)
    m = m.astype(np.float32) * np.clip((TREELINE_ABS + 80 - alt) / 160, 0, 1)
    return np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(3)), np.float32) / 255


def lake_mask(H):
    """Flood fill of near-tile texels below lake level, seeded in the photo's lake (port of the prototype)."""
    from collections import deque
    info = TJ['tiles']['near']; h, w = H.shape
    sx = (info['maxX'] - info['minX']) / w; sz = (info['maxZ'] - info['minZ']) / h
    si = int(round((0 - info['minX']) / sx)); sj = int(round((-80 - info['minZ']) / sz))
    below = H < -0.05; m = np.zeros(H.shape, bool)
    cand = np.argwhere(below[max(0, sj - 60):sj + 61, max(0, si - 60):si + 61])
    j0, i0 = cand[np.argmin(((cand - [60, 60]) ** 2).sum(1))] + [max(0, sj - 60), max(0, si - 60)]
    q = deque([(j0, i0)]); m[j0, i0] = True
    while q:
        j, i = q.popleft()
        for dj, di in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            a, b = j + dj, i + di
            if 0 <= a < h and 0 <= b < w and below[a, b] and not m[a, b]:
                m[a, b] = True; q.append((a, b))
    return np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1)), np.float32) / 255


def save_mask(name, ao, sh, forest, lake):
    rgb = np.dstack([ao, sh, np.maximum(forest, lake)]) * 255   # forest and lake never share a tile
    p = os.path.join(OUT, f'm_{name}.png'); Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), 'RGB').save(p, optimize=True)
    return os.path.getsize(p)


def scatter_trees(T, F, info, trail):
    rng = np.random.default_rng(7)
    h, w = F.shape; X, Z = grid(info, w, h)
    # only where the drone section of the route can see them: within 3.5 km of the Shore->Base trail
    pts = np.array(trail['points'])[trail['stopIndex'][1]:trail['stopIndex'][2]]
    d = np.full(F.shape, 1e9)
    for p in pts[::6]:
        d = np.minimum(d, np.hypot(X - p[0], Z - p[2]))
    wgt = (F * (d < 3500)).ravel()
    if wgt.sum() == 0: return []
    idx = rng.choice(wgt.size, size=min(N_TREES, int((wgt > 0).sum())), replace=False, p=wgt / wgt.sum())
    sx = (info['maxX'] - info['minX']) / w; sz = (info['maxZ'] - info['minZ']) / h
    x = X.ravel()[idx] + rng.uniform(-0.5, 0.5, idx.size) * sx; z = Z.ravel()[idx] + rng.uniform(-0.5, 0.5, idx.size) * sz
    y = T.at(x, z)
    s = rng.uniform(14, 26, idx.size)       # larch / stone pine heights, metres
    return [[round(float(a), 1), round(float(b), 1), round(float(c), 1), round(float(e), 1)] for a, b, c, e in zip(x, y, z, s)]


def cloud_plates():
    out = []
    for i, c in enumerate(CL):
        im = Image.open(os.path.join(PROTO, 'plates', c['file'])).convert('RGBA')
        a = np.asarray(im, np.float32) / 255
        lum = (0.3 * a[..., 0] + 0.6 * a[..., 1] + 0.1 * a[..., 2])
        al = a[..., 3]
        m = al > 0.05
        lo, hi = (np.percentile(lum[m], [5, 95]) if m.any() else (0, 1))
        shade = np.clip((lum - lo) / max(hi - lo, 1e-3), 0, 1)
        la = np.dstack([shade, al]) * 255
        p = f'cloud_{i}.png'
        Image.fromarray(la.astype(np.uint8), 'LA').save(os.path.join(OUT, p), optimize=True)
        out.append({**{k: c[k] for k in ('u0', 'v0', 'u1', 'v1')}, 'file': p})
    return out


def figure_plate():
    im = Image.open(os.path.join(ROOT, 'journey-handoff/reference/aidan_cutout.png')).convert('RGBA')
    im = im.resize((im.width * 360 // im.height, 360), Image.LANCZOS)
    a = np.asarray(im, np.float32) / 255
    r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    lum = 0.3 * r + 0.6 * g + 0.1 * b
    blueish = (b - r) > 0.12
    dark = lum < 0.2
    orange = (~blueish & (lum < 0.78)) | dark          # skin and shadows
    blue = blueish | dark | (~blueish & (lum < 0.32))  # board, plus darks print as the overprint (brown)
    # outline: a 2 px overprint band around the silhouette
    A = Image.fromarray((al * 255).astype(np.uint8))
    inner = np.asarray(A.filter(ImageFilter.MinFilter(5)), np.float32) / 255
    edge = (al > 0.5) & (inner < 0.5)
    orange |= edge; blue |= edge
    rgba = np.dstack([orange, blue, np.zeros_like(orange), al > 0.5]).astype(np.uint8) * 255
    Image.fromarray(rgba, 'RGBA').save(os.path.join(OUT, 'figure.png'), optimize=True)
    return [im.width, im.height]


def main():
    os.makedirs(OUT, exist_ok=True)
    cop, inv = copernicus(); tiles = swiss_tiles()
    raw = {n: decode_rgb(os.path.join(PROTO, f'data/{n}_height.png')) for n in ('near', 'horn', 'far')}
    H = {'near': raw['near'],
         'horn': fix_tile('horn', raw['horn'], cop, inv, tiles),
         'far': fix_tile('far', raw['far'], cop, inv, tiles)}
    info = dict(TJ['tiles'])
    T = Terrain([(n, info[n], H[n]) for n in ('near', 'horn', 'far')])
    H['outer'] = outer_tile(); info['outer'] = OUTER
    log(f'outer: {H["outer"].min():.0f}..{H["outer"].max():.0f} m')
    T_out = Terrain([(n, info[n], H[n]) for n in ('near', 'horn', 'far', 'outer')])

    sizes = {}
    # runtime heights per tier
    variants = {'near': [('near', 1024, 1024)],
                'horn': [('horn', 1500, 1800), ('horn_lo', 750, 900)],
                'far': [('far', 1024, 1195), ('far_lo', 512, 598)]}
    for n, vs in variants.items():
        for key, w, h in vs:
            sizes[f'h_{key}.png'] = save_height(key, H[n] if H[n].shape == (h, w) else resize_f(H[n], w, h))
    sizes['h_outer.png'] = save_height('outer', H['outer'], OUTER_PACK['offset'], OUTER_PACK['scale'])

    # masks (one resolution per tile; shared by tiers)
    mres = {'near': (1024, 1024, 2, 160, 6000), 'horn': (750, 900, 4, 400, 6000), 'far': (1024, 1195, 25, 2500, 9000)}
    trees = []
    for n, (w, h, r0, r1, sd) in mres.items():
        Hn = H[n] if H[n].shape == (h, w) else resize_f(H[n], w, h)
        X, Z = grid(info[n], w, h)
        Y = T.at(X, Z) if n == 'far' else Hn
        log(f'{n}: shadow'); sh = bake_shadow(T, X, Z, Y, sd)
        log(f'{n}: ao');     ao = bake_ao(T, X, Z, Y, r0, r1)
        forest = forest_mask(Hn, info[n]) if n == 'far' else np.zeros_like(Hn)
        lake = lake_mask(Hn) if n == 'near' else np.zeros_like(Hn)
        if n == 'far':
            trees = scatter_trees(T, forest, info[n], TR)
        sizes[f'm_{n}.png'] = save_mask(n, ao, sh, forest, lake)
    Xo, Zo = grid(OUTER, OUTER['w'], OUTER['h'])
    log('outer: shadow'); sh = bake_shadow(T_out, Xo, Zo, H['outer'], 25000)
    log('outer: ao');     ao = bake_ao(T_out, Xo, Zo, H['outer'], 300, 6000)
    sizes['m_outer.png'] = save_mask('outer', ao, sh, np.zeros_like(ao), np.zeros_like(ao))

    clouds = cloud_plates(); fig = figure_plate()
    for f in os.listdir(OUT):
        if f.startswith('cloud_') or f == 'figure.png': sizes[f] = os.path.getsize(os.path.join(OUT, f))

    route = {
        'note': 'Generated by journey-tools/bake.py. Local frame: y up (lake surface = 0), camera at C0; see georef.',
        'camera': TJ['camera'] | {'convention': None},
        'georef': G, 'sunDir': SUN.round(5).tolist(), 'summit': TJ['summit'],
        'lakeAbs': LAKE_ABS, 'heightPacking': {'offset': H_OFF, 'scale': H_SCALE},
        'tiles': info, 'tileFiles': {k: [v[0][0]] + [x[0] for x in v[1:]] for k, v in variants.items()} | {'outer': ['outer']},
        'tilePacking': {'outer': OUTER_PACK},
        'trail': {'points': [[round(c, 2) for c in p] for p in TR['points']], 'stops': TR['stops'],
                  'stopNames': TR['stopNames'], 'stopIndex': TR['stopIndex'], 'aidan': TR['aidan']},
        'clouds': clouds, 'figureSize': fig, 'trees': trees,
    }
    del route['camera']['convention']
    json.dump(route, open(os.path.join(OUT, 'route.json'), 'w'), separators=(',', ':'))
    sizes['route.json'] = os.path.getsize(os.path.join(OUT, 'route.json'))
    log(f'{len(trees)} trees'); tot = 0
    for k in sorted(sizes):
        print(f'  {k:18s} {sizes[k] / 1e6:6.2f} MB'); tot += sizes[k]
    print(f'  {"total":18s} {tot / 1e6:6.2f} MB')


if __name__ == '__main__':
    main()
