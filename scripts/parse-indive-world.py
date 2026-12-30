#!/usr/bin/env python3
# Baut die InDive-Datenbasis weltweit aus dem lokalen Zwischenspeicher (einmaliger Abruf 30.12.2026).
# Nur Faktenfelder; keine Beschreibungstexte, keine Fotos.
# Aufruf: python3 scripts/parse-indive-world.py [--raw ORDNER] [--out DATEI]
import re, json, glob, html, os, sys, collections, hashlib, math
from multiprocessing import Pool

WORLD = '/workspace/mv-sources/indive-world-raw'
MV = '/workspace/mv-sources/indive-raw'
MONTHS = {m: i + 1 for i, m in enumerate(['january','february','march','april','may','june','july','august','september','october','november','december'])}
MON = '|'.join(MONTHS)

def flight(s):
    big = ''
    for c in re.findall(r'self.__next_f.push\((.*?)\)<\/script>', s, re.S):
        try:
            a = json.loads(c)
            if len(a) > 1 and isinstance(a[1], str): big += a[1]
        except Exception:
            pass
    return big

def textlines(s):
    t = re.sub(r'<script.*?<\/script>|<style.*?</style>', '', s, flags=re.S)
    t = html.unescape(re.sub(r'<[^>]+>', '\n', t))
    return [x.strip() for x in t.split('\n') if x.strip()]

def ldjson(s):
    out = []
    for m in re.finditer(r'<script[^>]*application/ld\+json[^>]*>(.*?)<\/script>', s, re.S):
        try: out.append(json.loads(m.group(1)))
        except Exception: pass
    return out

LABELS = {'Destination', 'Depth', 'Level', 'Current', 'Entry', 'Coordinates', 'Details', 'Location', 'Visibility', 'Water', 'Type'}
def fact(lines, label):
    try: start = max(k for k, l in enumerate(lines) if l == 'Location')
    except ValueError: return None
    for k in range(start, len(lines) - 1):
        if lines[k] == label:
            v = lines[k + 1]
            return None if v in LABELS else v
    return None

def parse_depth(v):
    if not v: return None, None
    nums = [float(x.replace(',', '.')) for x in re.findall(r'\d+(?:[.,]\d+)?', v)]
    if not nums: return None, None
    if 'ft' in v and ' m' not in v:
        nums = [n * 0.3048 for n in nums]
    if len(nums) == 1:
        return None, round(nums[0])
    a, b = nums[0], nums[1]
    return round(min(a, b)), round(max(a, b))

def norm_level(v):
    if not v: return None
    s = v.lower()
    if 'begin' in s or 'novice' in s: return 'beginner'
    if 'interm' in s: return 'intermediate'
    if 'adv' in s or 'expert' in s or 'tech' in s: return 'advanced'
    return None

def norm_current(v):
    if not v: return None
    s = v.lower()
    if re.search(r'strong|extreme|high|heavy|fast', s): return 'high'
    if re.search(r'moderate|medium', s): return 'medium'
    if re.search(r'low|mild|weak|none|calm|slight|light', s): return 'low'
    return None

def current_from_text(t):
    # Nur eindeutige Aussagen; gemischte Angaben bleiben leer.
    found = set()
    for m in re.finditer(r'currents?\s+(?:is|are|can be|may be|is usually|can sometimes be)?\s*(?:often\s+|sometimes\s+|usually\s+)?(extreme|very strong|strong|moderate|medium|mild|low|weak|slight|light|calm)', t, re.I):
        found.add(norm_current(m.group(1)))
    for m in re.finditer(r'(very strong|strong|moderate|mild|weak|slight|little|no|low)\s+currents?', t, re.I):
        w = m.group(1).lower()
        found.add('low' if w in ('no', 'little') else norm_current(w))
    found.discard(None)
    return found.pop() if len(found) == 1 else None

def entry_from_text(t, types):
    boat = bool(re.search(r'entry is (?:by|from a) boat|boat entry|boat dive|access is by (?:a )?(?:guided )?boat|reached by (?:a )?(?:short )?boat|dive is by boat|by boat only', t, re.I))
    shore = bool(re.search(r'entry is (?:by|from the) shore|shore entry|shore dive|beach entry|entry from the (?:beach|shore)|walk-in', t, re.I))
    tl = ' '.join(types).lower()
    if 'shore' in tl: shore = True
    if 'boat' in tl: boat = True
    if boat and shore: return 'boat+shore'
    if boat: return 'boat'
    if shore: return 'shore'
    return None

def months_range(a, b):
    a, b = MONTHS[a.lower()], MONTHS[b.lower()]
    out = []
    m = a
    while True:
        out.append(m)
        if m == b: break
        m = m % 12 + 1
        if len(out) > 12: break
    return out

def season_from_text(t):
    # Satzweise; nur Aussagen zur Tauch-/Besuchszeit. Regenzeit, Tier-Saisons, Wassertemperatur ausgeschlossen.
    best, plain, allyear = None, None, False
    for sent in re.split(r'(?<=[.!?])\s+', t):
        sl = sent.lower()
        if re.search(r'rainy|monsoon|manta season|whale shark|wind|rough|cyclone|hurricane|typhoon|temperature|water in|jellyfish|closed|not be permitted', sl):
            if not re.search(r'best|recommend', sl): continue
        rng = None
        for p in [
            r'\b(?:from\s+)?(' + MON + r')\b\s*(?:to|until|through|till|-|–)\s*(?:early\s+|late\s+|mid[- ]?)?\b(' + MON + r')\b',
        ]:
            m = re.search(p, sent, re.I)
            if m: rng = months_range(m.group(1), m.group(2))
        if rng:
            if re.search(r'best|recommend|ideal|peak|main season|high season', sl):
                if best is None: best = rng
            elif re.search(r'season|dive|diving|visit', sl):
                if plain is None: plain = rng
            continue
        if re.search(r'(dive|dived|diving|diveable)', sl) and re.search(r'\b(all year|year[- ]round)\b', sl):
            allyear = True
        elif re.search(r'season is year[- ]round', sl):
            allyear = True
    if best: return best
    if plain: return plain
    if allyear: return list(range(1, 13))
    return None

TYPE_MAP = [
    (r'wreck', 'wreck'), (r'cave|cavern|grotto', 'cave'), (r'wall', 'wall'), (r'channel|kandu|\bpass\b', 'channel'),
    (r'pinnacle|thila|seamount', 'thila'), (r'manta', 'manta'), (r'muck|macro', 'muck'),
]
def site_type(types, name):
    tl = ' '.join(types).lower()
    for pat, t in TYPE_MAP:
        if re.search(pat, tl): return t, 'diveTypes'
    nl = name.lower()
    for pat, t in TYPE_MAP:
        if re.search(pat, nl): return t, 'name'
    if types: return 'reef', 'diveTypes'
    return None, None

def parse_file(f, url_hint=None):
    s = open(f, encoding='utf8', errors='ignore').read()
    if 'Just a moment' in s[:4000]: return None, 'blocked'
    lds = ldjson(s)
    ta = next((d for d in lds if d.get('@type') == 'TouristAttraction'), None)
    if not ta: return None, 'no-ld'
    url = ta.get('url') or url_hint
    bc_items = next((d['itemListElement'] for d in lds if d.get('@type') == 'BreadcrumbList'), [])
    bc = [x['name'] for x in bc_items]
    lines = textlines(s)
    geo = ta.get('geo') or {}
    lat, lon = geo.get('latitude'), geo.get('longitude')
    alt = ta.get('alternateName') or []
    if isinstance(alt, str): alt = [alt]
    about = ''
    if 'About' in lines:
        i = lines.index('About')
        j = lines.index('Dive conditions', i) if 'Dive conditions' in lines[i:] else min(len(lines), i + 30)
        about = ' '.join(lines[i + 1:j])
    for m in re.finditer(r'(?:also known as|also called|also referred to as)\s+(?:the\s+)?([^.;:()]{2,80})', about):
        seg = m.group(1)
        # Nur Namensaufzaehlungen: jedes Glied muss mit Grossbuchstabe/Ziffer beginnen und kurz sein.
        seg = re.split(r'\s+(?:and|which|because|since|as|where|in|on|near|by)\s+(?=[a-z])', seg)[0]
        for part in re.split(r'\s+or\s+|,\s*|\s+and\s+', seg):
            part = part.strip(' "\'')
            part = re.sub(r'^the\s+', '', part, flags=re.I)
            if not part or len(part) > 40: continue
            words = part.split()
            if len(words) > 5: continue
            if not re.match(r'^[A-Z0-9]', part): continue
            if any(w[0].islower() and w not in ('of', 'the', 'de', 'del', 'la', 'el', 'and', 'da', 'di') for w in words): continue
            if re.search(r'\b(is|are|dive|site|lies|located)', part, re.I): continue
            if len(part) < 3 or part in bc: continue
            if part.lower() != (ta.get('name') or '').lower() and part not in alt:
                alt.append(part)
    mblk = re.search(r'Dive types</span><div[^>]*>(.*?)</div>', s, re.S)
    types = [html.unescape(x) for x in re.findall(r'<span class="ds-chip">([^<]+)</span>', mblk.group(1))] if mblk else []
    species = []
    if 'Species Found Here' in lines:
        j = lines.index('Species Found Here') + 1
        while j + 1 < len(lines) and not lines[j].startswith('Show all') and lines[j] not in ('Send to a buddy', 'Dive logs', 'Location'):
            if re.match(r'^[A-Z][a-z]+ [a-z]', lines[j + 1]) or re.match(r'^[A-Z][a-z]+$', lines[j + 1]):
                species.append(lines[j]); j += 2
            else:
                j += 1
            if len(species) > 40: break
    depth_raw = fact(lines, 'Depth')
    dmin, dmax = parse_depth(depth_raw)
    level_raw = fact(lines, 'Level')
    cur_raw = fact(lines, 'Current')
    entry_raw = fact(lines, 'Entry')
    current = norm_current(cur_raw) or current_from_text(about)
    entry = None
    if entry_raw:
        e = entry_raw.lower()
        entry = 'boat+shore' if (e == 'both' or ('boat' in e and 'shore' in e)) else 'boat' if 'boat' in e else 'shore' if ('shore' in e or 'beach' in e) else None
    entry = entry or entry_from_text(about, types)
    path = url.replace('https://indive.io/', '').strip('/').split('/')
    country_slug = path[0]
    slug = path[-1]
    inner = [x for x in bc[1:-1]]
    region = inner[0] if inner else (bc[0] if bc else None)
    area = inner[-1] if len(inner) >= 2 else None
    st, st_src = site_type(types, ta.get('name') or slug)
    big = flight(s)
    mid = re.search(r'\{"id":"([0-9a-f-]{36})","slug":"' + re.escape(slug) + '"', big)
    rec = {
        'indiveId': mid.group(1) if mid else None,
        'slug': slug,
        'url': url,
        'name': ta.get('name') or slug,
        'alternativeNames': alt,
        'country': bc[0] if bc else None,
        'countrySlug': country_slug,
        'region': region,
        'area': area,
        'breadcrumb': bc,
        'lat': round(lat, 6) if isinstance(lat, (int, float)) else None,
        'lon': round(lon, 6) if isinstance(lon, (int, float)) else None,
        'siteType': st,
        'siteTypeSource': st_src,
        'diveTypes': types,
        'depthMinM': dmin,
        'depthMaxM': dmax,
        'depthRaw': depth_raw,
        'current': current,
        'currentRaw': cur_raw,
        'level': norm_level(level_raw),
        'levelRaw': level_raw,
        'species': species,
        'bestMonths': season_from_text(about),
        'entry': entry,
        'entryRaw': entry_raw,
    }
    return rec, 'ok'


def slugify(n):
    import unicodedata
    n = unicodedata.normalize('NFKD', n).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'-+', '-', re.sub(r'[^a-z0-9]+', '-', n)).strip('-')

def valid(lat, lon):
    return isinstance(lat, (int, float)) and isinstance(lon, (int, float)) and math.isfinite(lat) and math.isfinite(lon) \
        and -90 <= lat <= 90 and -180 <= lon <= 180 and not (lat == 0 and lon == 0)

def km(a, b, c, d):
    r = math.pi / 180
    x = math.sin((c-a)*r/2)**2 + math.cos(a*r)*math.cos(c*r)*math.sin((d-b)*r/2)**2
    return 12742 * math.asin(min(1, math.sqrt(x)))

def nkey(n):
    return re.sub(r'\s+', ' ', (n or '').strip().lower())

def map_points(f):
    s = open(f, encoding='utf8', errors='ignore').read()
    b = flight(s)
    dec = json.JSONDecoder()
    linked, simple = [], []
    # Nur Tauchplatz-Arrays «sites»; Tauchbasen («centers», «centres») werden nicht übernommen.
    for m in re.finditer(r'"sites":\[', b):
        try: arr, _ = dec.raw_decode(b, m.end() - 1)
        except Exception: continue
        for p in arr:
            if not isinstance(p, dict): continue
            name = p.get('name')
            lat, lon = p.get('lat'), p.get('lng', p.get('lon'))
            if not isinstance(name, str) or not name.strip() or not valid(lat, lon): continue
            href = p.get('href')
            if isinstance(href, str):
                parts = href.strip('/').split('/')
                if len(parts) >= 3 and parts[-2] == 'sites':
                    linked.append({'url': 'https://indive.io/' + href.strip('/'), 'id': p.get('id'),
                                   'name': name.strip(), 'lat': round(lat, 6), 'lon': round(lon, 6),
                                   'level': norm_level(p.get('difficulty')), 'levelRaw': p.get('difficulty')})
            elif set(p.keys()) <= {'name', 'lat', 'lng', 'lon'}:
                simple.append({'name': name.strip(), 'lat': round(lat, 6), 'lon': round(lon, 6)})
    return linked, simple

def worker(item):
    f, hint = item
    try:
        r, st = parse_file(f, hint)
    except Exception as e:
        r, st = None, 'error-' + type(e).__name__
    try:
        linked, simple = map_points(f)
    except Exception:
        linked, simple = [], []
    return f, hint, r, st, linked, simple

def arg(name, default):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default

def empty_record(**kw):
    rec = dict(indiveId=None, slug=None, url=None, name=None, alternativeNames=[], country=None,
               countrySlug=None, region=None, area=None, breadcrumb=[], lat=None, lon=None,
               siteType=None, siteTypeSource=None, diveTypes=[], depthMinM=None, depthMaxM=None,
               depthRaw=None, current=None, currentRaw=None, level=None, levelRaw=None, species=[],
               bestMonths=None, entry=None, entryRaw=None)
    rec.update(kw)
    return rec

def url_of_file(f):
    return 'https://indive.io/' + os.path.basename(f)[:-5].replace('__', '/')

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def main():
    world = arg('--raw', WORLD)
    files = [(f, None) for f in sorted(glob.glob(os.path.join(world, '*.html')))]
    if '--with-maldives' in sys.argv:
        for f in sorted(glob.glob(MV + '/site__*.html')):
            b = os.path.basename(f)[6:-5].split('__')
            files.append((f, 'https://indive.io/maldives/' + '/'.join(b)))
    out = arg('--out', os.path.join(ROOT, 'data/indive-world/sites.json'))
    sitemap = arg('--sitemap', os.path.join(MV, 'sitemap-sites.xml'))
    if not files:
        sys.exit('Keine zwischengespeicherten InDive-Seiten gefunden; bestehende Datenbasis bleibt unverändert.')
    jobs = int(arg('--jobs', str(min(6, os.cpu_count() or 1))))
    if jobs > 1:
        with Pool(jobs) as pool:
            results = pool.map(worker, files, chunksize=20)
    else:
        results = [worker(x) for x in files]

    recs, failures = [], []
    linked, simples = {}, []
    for f, hint, r, st, ls, ss in results:
        for p in ls:
            linked.setdefault(p['url'], p)
        if r is None:
            failures.append({'file': os.path.basename(f), 'reason': st})
            for p in ss: simples.append((p, None))
            continue
        if hint and (not r['url'] or 'maldives' not in r['url']): r['url'] = hint
        r['hasSitePage'] = True
        if not valid(r['lat'], r['lon']):
            p = linked.get(r['url'])
            if p:
                r['lat'], r['lon'] = p['lat'], p['lon']
            else:
                r['lat'] = r['lon'] = None
        recs.append(r)
        for p in ss: simples.append((p, r))

    # Ergänzende Koordinaten aus anderen zwischengespeicherten Karten
    for r in recs:
        if r['lat'] is None and r['url'] in linked:
            r['lat'], r['lon'] = linked[r['url']]['lat'], linked[r['url']]['lon']

    unique = []
    seen_url, seen_id = set(), set()
    duplicate_pages = 0
    for r in recs:
        if r['url'] in seen_url or (r['indiveId'] and r['indiveId'] in seen_id):
            duplicate_pages += 1
            continue
        unique.append(r); seen_url.add(r['url'])
        if r['indiveId']: seen_id.add(r['indiveId'])
    recs = unique
    page_count = len(recs)

    countries = {}
    regions = {}
    for r in recs:
        parts = r['url'].replace('https://indive.io/', '').strip('/').split('/')
        countries.setdefault(r['countrySlug'], r['country'])
        if len(parts) > 3:
            regions.setdefault('/'.join(parts[:parts.index('sites')]) if 'sites' in parts else '', (r['region'], r['area']))

    def title(slug):
        return ' '.join(w.capitalize() for w in slug.split('-'))

    added_linked = 0
    for url in sorted(linked):
        p = linked[url]
        if url in seen_url or (p['id'] and p['id'] in seen_id): continue
        parts = url.replace('https://indive.io/', '').strip('/').split('/')
        cs, slug = parts[0], parts[-1]
        if cs == 'maldives' and '--with-maldives' not in sys.argv: continue
        dest = '/'.join(parts[:-2])
        country = countries.get(cs) or title(cs)
        if dest in regions:
            region, area = regions[dest]
        elif len(parts) > 3:
            region, area = title(parts[-3]), None
        else:
            region, area = country, None
        st, st_src = site_type([], p['name'])
        recs.append(empty_record(indiveId=p['id'], slug=slug, url=url, name=p['name'], country=country,
            countrySlug=cs, region=region, area=area, lat=p['lat'], lon=p['lon'], siteType=st,
            siteTypeSource=st_src, level=p['level'], levelRaw=p['levelRaw'], hasSitePage=False, mapOnly=True))
        seen_url.add(url)
        if p['id']: seen_id.add(p['id'])
        added_linked += 1

    # Weitere benannte Kartenpunkte ohne Verweis
    index = collections.defaultdict(list)
    for r in recs:
        if r['lat'] is None: continue
        for n in [r['name'], *(r['alternativeNames'] or [])]:
            index[nkey(n)].append(r)
    added_simple = 0
    for p, parent in simples:
        if parent is None: continue
        n = nkey(p['name'])
        if any(km(p['lat'], p['lon'], r['lat'], r['lon']) <= 2 for r in index[n]): continue
        digest = hashlib.sha1(f"{n}|{p['lat']:.5f}|{p['lon']:.5f}".encode()).hexdigest()[:10]
        st, st_src = site_type([], p['name'])
        rec = empty_record(slug=(slugify(p['name']) or 'site') + '-' + digest, url=parent['url'], name=p['name'],
            country=parent['country'], countrySlug=parent['countrySlug'], region=parent['region'],
            area=parent['area'], lat=p['lat'], lon=p['lon'], siteType=st, siteTypeSource=st_src,
            hasSitePage=False, mapOnly=True)
        recs.append(rec); index[n].append(rec); added_simple += 1

    recs.sort(key=lambda r: (r['countrySlug'] or '', r['slug'] or '', r['url'] or ''))
    cov_info = {'cachedPages': len(files), 'pageSites': page_count, 'mapOnlyLinked': added_linked,
                'mapOnlyUnlinked': added_simple, 'duplicatePages': duplicate_pages, 'failures': failures}
    if sitemap and os.path.exists(sitemap):
        urls = [u for u in re.findall(r'<loc>([^<]+)</loc>', open(sitemap, encoding='utf8').read())
                if '/sites/' in u and not u.startswith('https://indive.io/maldives/')]
        cached = {url_of_file(f) for f, h in files if h is None}
        cov_info['sitemapUrls'] = len(urls)
        cov_info['sitemapPending'] = sum(1 for u in urls if u not in cached)
        cov_info['sitemapIncluded'] = sum(1 for u in urls if u in seen_url)
    for f in cov_info['failures']:
        u = 'https://indive.io/' + f['file'][:-5].replace('__', '/')
        f['recoveredFromMap'] = u in seen_url
    fetch_results = os.path.join(world, 'fetch-results.json')
    if os.path.exists(fetch_results):
        try:
            fr = json.load(open(fetch_results, encoding='utf8'))
            cov_info['fetchFailures'] = [{'url': u, 'status': v.get('status')} for u, v in sorted(fr.items())
                                         if v.get('ok') is False and url_of_file_cached(world, u) is False]
        except (ValueError, OSError):
            pass  # Der laufende Abruf schreibt die Datei gerade; beim nächsten Lauf erneut auslesen.

    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    data = {'source': 'InDive (indive.io)', 'license': 'CC BY-NC-SA 4.0',
            'licenseUrl': 'https://creativecommons.org/licenses/by-nc-sa/4.0/', 'retrievedAt': '2026-12-30',
            'note': 'Quelle: InDive (indive.io), CC BY-NC-SA 4.0, abgerufen am 30.12.2026, einmaliger Import',
            'count': len(recs), 'extraction': cov_info, 'sites': recs}
    with open(out + '.tmp', 'w', encoding='utf8') as fh:
        json.dump(data, fh, ensure_ascii=False, separators=(',', ':'))
    os.replace(out + '.tmp', out)
    print('parsed', len(recs), json.dumps(cov_info, ensure_ascii=False))
    print('no coord', sum(1 for r in recs if r['lat'] is None), 'countries', len(set(r['countrySlug'] for r in recs)))

def url_of_file_cached(world, u):
    fn = u.replace('https://indive.io/', '').strip('/').replace('/', '__') + '.html'
    return os.path.exists(os.path.join(world, fn))

if __name__ == '__main__':
    main()
