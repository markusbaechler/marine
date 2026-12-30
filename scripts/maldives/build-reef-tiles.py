#!/usr/bin/env python3
# v54 · Regionale Riff- und Landkacheln für die Strömung über das ganze Bild.
# Riffe: Allen Coral Atlas, geomorphische Zonen (CC BY 4.0), öffentlicher WFS.
# Land: OpenStreetMap (ODbL), aus polys.json (v50b).
# Kacheln von TILE Grad, je Kachel Polygone mit Rand MARGIN Grad, damit Ausschnitte am Kachelrand vollständig sind.
# Koordinaten als Delta in 1e-5 Grad.
# Aufruf: build-reef-tiles.py <geo-dir> <polys.json> <outdir> [tolM]
import sys, json, math, gzip, glob, os
from shapely.geometry import Polygon, shape, box
from shapely.ops import unary_union

GEO, POLYS, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
TOL = float(sys.argv[4]) if len(sys.argv) > 4 else 12
TILE = 0.1
MARGIN = 0.06
REEF = {'Reef Crest', 'Outer Reef Flat', 'Inner Reef Flat', 'Reef Slope', 'Sheltered Reef Slope', 'Back Reef Slope', 'Plateau'}
os.makedirs(OUT, exist_ok=True)

feats = []
for fn in sorted(glob.glob(GEO + '/geo-*.json')):
    feats += json.load(open(fn))['features']
reef = []
for f in feats:
    if f['properties'].get('class_name') in REEF and f.get('geometry'):
        g = shape(f['geometry'])
        reef.append(g if g.is_valid else g.buffer(0))
reefU = unary_union(reef)

P = json.load(open(POLYS))
def mk(p):
    g = Polygon([(x[1], x[0]) for x in p['outer']], [[(x[1], x[0]) for x in h] for h in p['holes']])
    return g if g.is_valid else g.buffer(0)
landU = unary_union([mk(p) for p in P['land']])
reefU = reefU.difference(landU)

def parts(geom):
    out = []
    if geom.is_empty:
        return out
    for g in getattr(geom, 'geoms', [geom]):
        if g.geom_type == 'Polygon':
            out.append(g)
        elif hasattr(g, 'geoms'):
            out += [h for h in g.geoms if h.geom_type == 'Polygon']
    return out

def simplify_m(g, lat0):
    from shapely import affinity
    kx = 111320 * math.cos(math.radians(lat0))
    gm = affinity.scale(g, kx, 110540, origin=(0, 0))
    gm = gm.simplify(TOL, preserve_topology=True)
    return affinity.scale(gm, 1 / kx, 1 / 110540, origin=(0, 0))

def enc(coords):
    flat = []
    px = py = 0
    for x, y in coords[:-1]:
        ix = round(x * 1e5)
        iy = round(y * 1e5)
        flat.append(ix - px)
        flat.append(iy - py)
        px, py = ix, iy
    return flat

def polys_json(g):
    res = []
    for p in parts(g):
        if p.area * 111000 * 110540 < 400:
            continue
        res.append([enc(list(p.exterior.coords))] + [enc(list(h.coords)) for h in p.interiors])
    return res

minx, miny, maxx, maxy = 72.4, -0.9, 74.0, 7.3
index = {}
total = 0
totalgz = 0
x = math.floor(minx / TILE)
while x * TILE < maxx:
    y = math.floor(miny / TILE)
    while y * TILE < maxy:
        tb = box(x * TILE - MARGIN, y * TILE - MARGIN, (x + 1) * TILE + MARGIN, (y + 1) * TILE + MARGIN)
        lat0 = (y + 0.5) * TILE
        r = reefU.intersection(tb)
        l = landU.intersection(tb)
        if not r.is_empty:
            r = simplify_m(r, lat0)
        if not l.is_empty:
            l = simplify_m(l, lat0)
        rj = polys_json(r)
        lj = polys_json(l)
        # umschlossene Lagunen (Löcher im Riffkörper)
        holes = []
        for p in parts(r):
            for h in p.interiors:
                hg = Polygon(h)
                if hg.area * 111000 * 110540 >= 20000:
                    holes.append(enc(list(hg.exterior.coords)))
        if rj or lj:
            key = f'{x}_{y}'
            txt = json.dumps({'r': rj, 'l': lj, 'h': holes}, separators=(',', ':'))
            open(os.path.join(OUT, f'{key}.json'), 'w').write(txt)
            index[key] = len(txt)
            total += len(txt)
            totalgz += len(gzip.compress(txt.encode(), 9))
        y += 1
    x += 1
idx = {'v': 1, 'tile': TILE, 'margin': MARGIN, 'tolM': TOL, 'unit': 1e-5,
       'sources': ['Allen Coral Atlas (CC BY 4.0)', 'OpenStreetMap contributors (ODbL 1.0)'],
       'tiles': sorted(index)}
open(os.path.join(OUT, 'index.json'), 'w').write(json.dumps(idx, separators=(',', ':')))
print('tiles', len(index), 'bytes', total, 'gzip', totalgz, 'max tile', max(index.values()) if index else 0)
