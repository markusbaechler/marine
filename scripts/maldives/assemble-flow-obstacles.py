import json, math
from collections import defaultdict
raw=json.load(open('osm-raw.json'))['elements']
rel=json.load(open('osm-rel.json'))['elements']

def key(p): return (round(p['lat'],7), round(p['lon'],7))
def rings_from_members(members, role):
    segs=[]
    for m in members:
        if m['role']!=role and not (role=='outer' and m['role']==''):
            continue
        g=m.get('geometry') or []
        if len(g)>=2: segs.append([(p['lat'],p['lon']) for p in g])
    rings=[]
    while segs:
        cur=segs.pop()
        changed=True
        while changed and cur[0]!=cur[-1]:
            changed=False
            for i,s in enumerate(segs):
                if s[0]==cur[-1]: cur=cur+s[1:]
                elif s[-1]==cur[-1]: cur=cur+s[::-1][1:]
                elif s[-1]==cur[0]: cur=s[:-1]+cur
                elif s[0]==cur[0]: cur=s[::-1][:-1]+cur
                else: continue
                segs.pop(i); changed=True; break
        rings.append(cur)
    return rings

land=[]; reef=[]
open_coast=[]
for e in raw:
    if e['type']!='way': continue
    t=e['tags']; g=[(p['lat'],p['lon']) for p in e.get('geometry',[])]
    if len(g)<3: continue
    closed = g[0]==g[-1]
    nat=t.get('natural')
    if nat=='coastline':
        if closed: land.append({'id':e['id'],'outer':g,'holes':[],'src':'coastline'})
        else: open_coast.append(g)
    elif nat=='reef' and closed:
        reef.append({'id':e['id'],'outer':g,'holes':[],'src':'reef'})
    elif nat in ('beach','sand') and closed:
        land.append({'id':e['id'],'outer':g,'holes':[],'src':nat})
    elif t.get('place') in ('island','islet') and closed and nat!='coastline':
        land.append({'id':e['id'],'outer':g,'holes':[],'src':'place'})
# chain open coastline
segs=open_coast[:]
chained=0
while segs:
    cur=segs.pop()
    changed=True
    while changed and cur[0]!=cur[-1]:
        changed=False
        for i,s in enumerate(segs):
            if s[0]==cur[-1]: cur=cur+s[1:]
            elif s[-1]==cur[-1]: cur=cur+s[::-1][1:]
            elif s[-1]==cur[0]: cur=s[:-1]+cur
            elif s[0]==cur[0]: cur=s[::-1][:-1]+cur
            else: continue
            segs.pop(i); changed=True; break
    if cur[0]==cur[-1]:
        land.append({'id':None,'outer':cur,'holes':[],'src':'coastline-chained'}); chained+=1
    else:
        print('unclosed coastline chain', len(cur), cur[0], cur[-1])

bad=0
for e in rel:
    t=e['tags']
    outers=rings_from_members(e['members'],'outer')
    inners=rings_from_members(e['members'],'inner')
    for o in outers:
        if o[0]!=o[-1]: bad+=1; continue
        poly={'id':e['id'],'outer':o,'holes':[h for h in inners if h[0]==h[-1]],'src':'rel'}
        if t.get('natural')=='reef': reef.append(poly)
        else: land.append(poly)
print('land',len(land),'reef',len(reef),'chained',chained,'bad rel outers',bad)
json.dump({'land':land,'reef':reef},open('polys.json','w'))
