#!/usr/bin/env python3
# v50b · Hindernisse für die Strömungsanimation: pro Malediven-Tauchplatz Land- und Riffpolygone (OSM, ODbL)
# innerhalb von radiusM, vereinfacht, in Metern ost/nord relativ zum Platz, Delta-kodiert.
# Aufruf: python3 scripts/maldives/build-flow-obstacles.py polys.json public/data/mv/flow-obstacles.json [radiusM] [tolM]
# polys.json entsteht aus den Overpass-Antworten (flow-obstacles.overpassql) mit assemble-flow-obstacles.py.
import sys
import json, math, gzip, sys
from shapely.geometry import Polygon, Point, box
from shapely.strtree import STRtree
from shapely.ops import unary_union
# Eingabe: polys.json aus assemble_flow_obstacles.py (Land- und Riffpolygone aus OSM)
def mk(p):
    g=Polygon([(x[1],x[0]) for x in p['outer']], [[(x[1],x[0]) for x in h] for h in p['holes']])
    return g if g.is_valid else g.buffer(0)
P=json.load(open(sys.argv[1]))
OUT=sys.argv[2]
land=[mk(p) for p in P['land']]
reef=[mk(p) for p in P['reef']]
landU=unary_union(land)
reefU=unary_union(reef).difference(landU)
lt=STRtree(land); rt=STRtree(reef)
R=float(sys.argv[3]) if len(sys.argv)>3 else 2500
TOL=float(sys.argv[4]) if len(sys.argv)>4 else 10
sites=json.load(open('/tmp/marine-v50/public/data/mv/sites.v2.json'))['sites']
out={}
stats={'sites':0,'nopos':0,'reef':0,'land':0,'siteInReef':0,'siteOnLand':0}
def rings(geom):
    polys = []
    if geom.is_empty: return polys
    gs = getattr(geom,'geoms',[geom])
    for g in gs:
        if g.geom_type=='Polygon': polys.append(g)
        elif hasattr(g,'geoms'):
            polys += [h for h in g.geoms if h.geom_type=='Polygon']
    return polys
def enc_ring(coords, lat0, lon0, kx):
    pts=[]
    px=py=0
    flat=[]
    for x,y in coords[:-1]:
        ix=round((x-lon0)*kx)
        iy=round((y-lat0)*110540)
        flat.append(ix-px); flat.append(iy-py)
        px,py=ix,iy
    return flat
for s in sites:
    stats['sites']+=1
    if not s['positions']:
        stats['nopos']+=1; continue
    lat0,lon0=s['positions'][0]['lat'],s['positions'][0]['lon']
    kx=111320*math.cos(math.radians(lat0))
    dlat=R/110540; dlon=R/kx
    clip=box(lon0-dlon, lat0-dlat, lon0+dlon, lat0+dlat)
    # circular clip in metres approximated by buffer in degrees -> use box then filter by distance
    circ=Point(lon0,lat0).buffer(1,quad_segs=16)
    # anisotropic buffer
    from shapely import affinity
    circ=affinity.scale(circ, dlon, dlat, origin=(lon0,lat0))
    entry={'l':[], 'r':[]}
    for key, tree, geoms in (('l', lt, land), ('r', rt, reef)):
        idx=tree.query(circ)
        if len(idx)==0: continue
        u=unary_union([geoms[i] for i in idx])
        if key=='r': u=u.difference(landU)
        u=u.intersection(circ)
        # simplify in metre space
        um=affinity.scale(u, kx, 110540, origin=(lon0,lat0))
        um=um.simplify(TOL, preserve_topology=True)
        u=affinity.scale(um, 1/kx, 1/110540, origin=(lon0,lat0))
        for poly in rings(u):
            if poly.area*kx*110540 < 150: continue
            outer=enc_ring(list(poly.exterior.coords), lat0, lon0, kx)
            holes=[enc_ring(list(h.coords), lat0, lon0, kx) for h in poly.interiors]
            entry[key].append([outer]+holes)
    pt=Point(lon0,lat0)
    if entry['r']: stats['reef']+=1
    if entry['l']: stats['land']+=1
    if any(reef[i].covers(pt) for i in rt.query(pt)): stats['siteInReef']+=1
    if any(land[i].covers(pt) for i in lt.query(pt)): stats['siteOnLand']+=1
    if entry['l'] or entry['r']:
        out[s['siteId']]=entry
obj={'v':1,'source':'OpenStreetMap contributors (ODbL 1.0)','osmBase':'2026-12-30T05:36:58Z','radiusM':int(R),'unit':'m','sites':out}
txt=json.dumps(obj,separators=(',',':'))
fn=OUT
open(fn,'w').write(txt)
print(fn, 'bytes', len(txt.encode()), 'gzip', len(gzip.compress(txt.encode(),9)), stats)
