#!/usr/bin/env python3
# v53 · Riffform für die Strömungssimulation aus dem Allen Coral Atlas (geomorphische Karte, CC BY 4.0).
# Quelle: öffentlicher WFS https://allencoralatlas.org/geoserver/ows (Layer coral-atlas:geomorphic_data_verbose),
# ohne Konto abrufbar. Als Riffkörper gelten: Reef Crest, Outer Reef Flat, Inner Reef Flat, Reef Slope,
# Sheltered Reef Slope, Back Reef Slope, Plateau. Lagunen (Shallow/Deep Lagoon) sind Wasser.
# Ausgabe: pro Tauchplatz die Riffpolygone innerhalb radiusM, in Metern ost/nord relativ zum ORIGINAL-Pin,
# Delta-kodiert wie flow-obstacles.json. Zusätzlich optional ein Anzeige-Pin auf der Riffkante.
# Aufruf: python3 scripts/maldives/build-reef-shapes.py <geo-dir> <polys.json (OSM Land)> <out.json> [radiusM] [tolM]
import sys, json, math, gzip, glob
from shapely.geometry import Polygon, Point, shape
from shapely.strtree import STRtree
from shapely.ops import unary_union
from shapely import affinity

GEO, POLYS, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
R = float(sys.argv[4]) if len(sys.argv) > 4 else 2200
TOL = float(sys.argv[5]) if len(sys.argv) > 5 else 6
HERE = __file__.rsplit('/scripts/', 1)[0]
REEF = {'Reef Crest', 'Outer Reef Flat', 'Inner Reef Flat', 'Reef Slope', 'Sheltered Reef Slope', 'Back Reef Slope', 'Plateau'}

feats = []
for fn in sorted(glob.glob(GEO + '/geo-*.json')):
    feats += json.load(open(fn))['features']
reef = []
for f in feats:
    if f['properties'].get('class_name') in REEF and f.get('geometry'):
        g = shape(f['geometry'])
        reef.append(g if g.is_valid else g.buffer(0))
reefU = unary_union(reef)
parts = list(getattr(reefU, 'geoms', [reefU]))
rt = STRtree(parts)

P = json.load(open(POLYS))
def mk(p):
    g = Polygon([(x[1], x[0]) for x in p['outer']], [[(x[1], x[0]) for x in h] for h in p['holes']])
    return g if g.is_valid else g.buffer(0)
land = [mk(p) for p in P['land']]
lnt = STRtree(land)

sites = json.load(open(HERE + '/public/data/mv/sites.v2.json'))['sites']

def rings(geom):
    out = []
    if geom.is_empty:
        return out
    for g in getattr(geom, 'geoms', [geom]):
        if g.geom_type == 'Polygon':
            out.append(g)
        elif hasattr(g, 'geoms'):
            out += [h for h in g.geoms if h.geom_type == 'Polygon']
    return out

def enc_ring(coords, lat0, lon0, kx):
    px = py = 0
    flat = []
    for x, y in coords[:-1]:
        ix = round((x - lon0) * kx)
        iy = round((y - lat0) * 110540)
        flat.append(ix - px); flat.append(iy - py)
        px, py = ix, iy
    return flat

SNAP_MIN_M = 40
SNAP_MAX_M = 300
SNAP_TYPES = {'thila', 'reef'}

out = {}
snaps = {}
lagoons = {}
stats = {'sites': 0, 'nopos': 0, 'withReef': 0, 'reefNear700': 0, 'siteInReef': 0, 'snapped': 0}
for s in sites:
    stats['sites'] += 1
    if not s['positions']:
        stats['nopos'] += 1
        continue
    lat0, lon0 = s['positions'][0]['lat'], s['positions'][0]['lon']
    kx = 111320 * math.cos(math.radians(lat0))
    dlat = R / 110540; dlon = R / kx
    circ = affinity.scale(Point(lon0, lat0).buffer(1, quad_segs=24), dlon, dlat, origin=(lon0, lat0))
    idx = rt.query(circ)
    entry = []
    holes_out = []
    if len(idx):
        u_full = unary_union([parts[i] for i in idx])
        # Lagunen, die vom Riffkörper umschlossen sind (Löcher), als ruhige Zonen speichern.
        for poly in rings(u_full):
            for h in poly.interiors:
                hg = Polygon(h)
                if hg.area * kx * 110540 < 20000 or not hg.intersects(circ):
                    continue
                hm = affinity.scale(hg.intersection(circ.buffer(0.002)), kx, 110540, origin=(lon0, lat0)).simplify(TOL, preserve_topology=True)
                hg2 = affinity.scale(hm, 1 / kx, 1 / 110540, origin=(lon0, lat0))
                for hp in rings(hg2):
                    holes_out.append(enc_ring(list(hp.exterior.coords), lat0, lon0, kx))
        u = u_full.intersection(circ)
        um = affinity.scale(u, kx, 110540, origin=(lon0, lat0)).simplify(TOL, preserve_topology=True)
        u = affinity.scale(um, 1 / kx, 1 / 110540, origin=(lon0, lat0))
        for poly in rings(u):
            if poly.area * kx * 110540 < 200:
                continue
            outer = enc_ring(list(poly.exterior.coords), lat0, lon0, kx)
            holes = [enc_ring(list(h.coords), lat0, lon0, kx) for h in poly.interiors]
            entry.append([outer] + holes)
    if entry:
        stats['withReef'] += 1
        out[s['siteId']] = entry
    if holes_out:
        lagoons[s['siteId']] = holes_out
        stats['withLagoon'] = stats.get('withLagoon', 0) + 1
    pt = Point(lon0, lat0)
    near = rt.query(pt.buffer(0.03))
    inside = any(parts[i].contains(pt) for i in rt.query(pt))
    if inside:
        stats['siteInReef'] += 1
    d = min([parts[i].distance(pt) * 111000 for i in near] + [1e9])
    if inside or d <= 700:
        stats['reefNear700'] += 1
    # Pin-Korrektur nur als Anzeige: Originalkoordinaten bleiben unverändert.
    if (not inside and s.get('quality') == 'approximate' and s.get('siteType') in SNAP_TYPES
            and SNAP_MIN_M <= d <= SNAP_MAX_M):
        onland = any(land[i].contains(pt) for i in lnt.query(pt))
        if not onland:
            best = None
            for i in near:
                dd = parts[i].distance(pt)
                if best is None or dd < best[0]:
                    best = (dd, parts[i])
            if best:
                from shapely.ops import nearest_points
                q = nearest_points(pt, best[1])[1]
                snaps[s['siteId']] = [round(q.y, 6), round(q.x, 6), round(d)]
                stats['snapped'] += 1

obj = {
    'v': 1,
    'source': 'Allen Coral Atlas geomorphic zonation, Allen Coral Atlas Partnership and Arizona State University (CC BY 4.0)',
    'classes': sorted(REEF),
    'radiusM': int(R),
    'tolM': TOL,
    'unit': 'm',
    'sites': out,
    'snap': snaps,
    'lagoon': lagoons,
}
txt = json.dumps(obj, separators=(',', ':'))
open(OUT, 'w').write(txt)
print(OUT, 'bytes', len(txt.encode()), 'gzip', len(gzip.compress(txt.encode(), 9)), stats)
