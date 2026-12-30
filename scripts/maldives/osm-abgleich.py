#!/usr/bin/env python3
"""
OSM-Abgleich für den Malediven-Piloten (Arbeitspaket A).
Nachbau von osm-abgleich.py gemäss Entwicklungsauftrag Abschnitt 1, 2 & 5.
Verwendet pyosmium auf dem datierten Geofabrik-Auszug maldives-261228.osm.pbf.
"""
import csv
import json
import math
import re
import sys
import osmium

REVIEW_DATE = "2026-12-29"

def norm_name(n):
    n = re.sub(r"\([^)]*\)", "", str(n or ""))
    return re.sub(r"[^a-z0-9]+", " ", n.lower()).strip()

def norm_nospace(n):
    return norm_name(n).replace(" ", "")

def haversine_km(lat1, lon1, lat2, lon2):
    R = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = math.sin(dlat / 2) ** 2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon / 2) ** 2
    return 2 * R * math.asin(math.sqrt(min(1.0, a)))

def classify_osm_object(tags):
    """Klassifiziert ein OSM-Objekt gemäss Arbeitspaket A."""
    name = tags.get("name") or tags.get("name:en") or ""
    nl = name.lower()
    amenity = tags.get("amenity", "")
    shop = tags.get("shop", "")
    building = tags.get("building", "")
    leisure = tags.get("leisure", "")
    tourism = tags.get("tourism", "")
    divespot = tags.get("scuba_diving:divespot", "")
    seamark = tags.get("seamark:type", "")
    historic = tags.get("historic", "")
    scuba_type = tags.get("scuba_diving:type", "")
    entry_shore = tags.get("scuba_diving:entry", "") == "shore"

    if amenity == "dive_centre" or shop == "scuba_diving" or "divebase" in nl or "dive center" in nl or "dive centre" in nl or "divepoint" in nl or "diverland" in nl or "diving school" in nl or "scuba" in nl and ("center" in nl or "centre" in nl or "shop" in nl):
        return "betrieb", "Tauchbasis/Shop/Ausbildung (kein Tauchplatz)"
    if building == "yes" or tags.get("access") == "private" or "email" in tags:
        return "betrieb", "Gebäude oder private Einrichtung"
    if leisure == "swimming_pool":
        return "anderes", "Ausbildungsbecken"
    if re.search(r"\b(exit|entrance|entrence|entry)\b", nl) or (entry_shore and re.search(r"\d", nl)):
        return "teilpunkt", "Ein- oder Ausstiegspunkt (Unterpunkt mit Nummer)"
    if scuba_type == "snorkeling" or tags.get("scuba_diving:type:snorkeling") == "yes":
        if "shark" not in nl and "reef" not in nl and not tags.get("name"):
            return "anderes", "Schnorchel-Weg/Punkt ohne ausdrückliche Tauchplatz-Markierung"
    if divespot and divespot != "no":
        return "platz", "Ausdrücklich als scuba_diving:divespot markiert"
    if tourism == "dive_site" or seamark in ("dive_site", "diving"):
        return "platz", "Ausdrücklich als Tauchplatz markiert (tourism/seamark)"
    if historic == "wreck" or seamark == "wreck":
        if name:
            return "wrack", "Benanntes Wrack (benötigt separaten Tauchplatz-Nachweis)"
        return "anderes", "Unbenanntes Wrack ohne Tauchplatz-Nachweis"
    if tags.get("natural") == "reef" or tourism == "attraction":
        return "platz_kandidat", "Riff/Attraktion mit sport=scuba_diving"
    if tags.get("sport") == "scuba_diving":
        if not name:
            return "unklar", "Nur sport=scuba_diving ohne Namen"
        return "unklar", "Nur sport=scuba_diving ohne ausdrückliche Tauchplatz-Markierung"
    return "unklar", "Sonstiges Kandidatenobjekt"

class PbfReader(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.node_coords = {}
        self.candidates = []
        self.islands = []

    def _matches(self, d):
        if "scuba_diving:divespot" in d and d["scuba_diving:divespot"] != "no":
            return True
        if d.get("sport") == "scuba_diving":
            return True
        if d.get("seamark:type") in ("dive_site", "diving"):
            return True
        if d.get("tourism") == "dive_site":
            return True
        if (d.get("historic") == "wreck" or d.get("seamark:type") == "wreck") and d.get("name"):
            return True
        return False

    def node(self, n):
        if not n.location.valid():
            return
        lat, lon = n.location.lat, n.location.lon
        self.node_coords[n.id] = (lat, lon)
        d = {t.k: t.v for t in n.tags}
        if self._matches(d):
            self.candidates.append({"osmType": "node", "osmId": n.id, "lat": lat, "lon": lon, "tags": d})
        if d.get("place") in ("island", "islet", "town", "village") and d.get("name"):
            self.islands.append({"name": d["name"], "lat": lat, "lon": lon, "place": d["place"]})

    def way(self, w):
        d = {t.k: t.v for t in w.tags}
        coords = [self.node_coords[nd.ref] for nd in w.nodes if nd.ref in self.node_coords]
        lat = sum(c[0] for c in coords) / len(coords) if coords else None
        lon = sum(c[1] for c in coords) / len(coords) if coords else None
        if self._matches(d):
            self.candidates.append({"osmType": "way", "osmId": w.id, "lat": lat, "lon": lon, "tags": d, "isClosed": len(w.nodes) >= 4 and w.nodes[0].ref == w.nodes[-1].ref})
        if d.get("place") in ("island", "islet") and d.get("name") and lat is not None:
            self.islands.append({"name": d["name"], "lat": lat, "lon": lon, "place": d["place"]})

    def relation(self, r):
        d = {t.k: t.v for t in r.tags}
        if self._matches(d):
            self.candidates.append({"osmType": "relation", "osmId": r.id, "lat": None, "lon": None, "tags": d})

def main():
    if len(sys.argv) < 3:
        print("Usage: osm-abgleich.py <maldives.osm.pbf> <dive-sites-global.json> [--json <out.json>]", file=sys.stderr)
        sys.exit(2)
    pbf_path, db_path = sys.argv[1], sys.argv[2]
    json_out = None
    if "--json" in sys.argv:
        json_out = sys.argv[sys.argv.index("--json") + 1]

    with open(db_path, "r", encoding="utf-8") as f:
        db = json.load(f)
    mv = [s for s in db["sites"] if s[3] == "Malediven" or str(s[0]).startswith("mv-")]
    cur_mv = [s for s in mv if s[11] == 0]
    osm_mv = [s for s in mv if s[11] == 2]

    legacy_osm_map = {}
    for s in osm_mv:
        m = re.search(r"(\d+)$", str(s[0]))
        if m:
            legacy_osm_map[int(m.group(1))] = s

    cur_by_nospace = {norm_nospace(s[1]): s for s in cur_mv}

    reader = PbfReader()
    reader.apply_file(pbf_path)

    rows = []
    for c in reader.candidates:
        d = c["tags"]
        name = d.get("name") or d.get("name:en") or ""
        in_legacy = c["osmId"] in legacy_osm_map
        legacy_id = legacy_osm_map[c["osmId"]][0] if in_legacy else ""
        cat, cat_reason = classify_osm_object(d)

        # Nearest island
        nearest_island = ""
        nearest_island_km = None
        if c["lat"] is not None:
            best = min(reader.islands, key=lambda isl: haversine_km(c["lat"], c["lon"], isl["lat"], isl["lon"]))
            nearest_island = best["name"]
            nearest_island_km = round(haversine_km(c["lat"], c["lon"], best["lat"], best["lon"]), 2)

        # Match against curated sites by name (nospace) or proximity < 250m
        cur_match = cur_by_nospace.get(norm_nospace(name)) if name else None
        cur_match_id = cur_match[0] if cur_match else ""
        cur_match_dist_km = round(haversine_km(c["lat"], c["lon"], cur_match[4], cur_match[5]), 2) if (cur_match and c["lat"] is not None) else None

        near_legacy = []
        if c["lat"] is not None:
            for s in mv:
                if in_legacy and s[0] == legacy_id:
                    continue
                dkm = haversine_km(c["lat"], c["lon"], s[4], s[5])
                if dkm < 0.25:
                    near_legacy.append(f"{s[0]}({int(dkm*1000)}m)")

        depth_tags = {k: v for k, v in d.items() if "depth" in k.lower()}

        # Decision for extra OSM objects
        if in_legacy:
            decision = "seeLegacy"
            decision_reason = f"Bereits in pruefliste-mv.csv unter {legacy_id} entschieden"
        elif cat in ("betrieb", "anderes"):
            decision = "exclude"
            decision_reason = cat_reason
        elif cat == "teilpunkt":
            decision = "hold"
            decision_reason = f"{cat_reason} — als Unterpunkt vermerkt, kein eigenständiger Katalogplatz"
        elif cur_match:
            decision = "hold"
            decision_reason = f"Namensgleichheit mit kuratiertem Eintrag {cur_match_id} (Abstand {cur_match_dist_km} km) — räumliche Klärung nötig"
        elif cat == "wrack":
            decision = "hold"
            decision_reason = "Wrack ohne eigenständigen Tauchplatz-Beleg — vor Freigabe prüfen"
        elif cat in ("platz", "platz_kandidat"):
            if d.get("verified", "").startswith("no"):
                decision = "hold"
                decision_reason = "OSM-Tag verified=no (ungeprüfter Import von dive-links.com)"
            elif not name:
                decision = "hold"
                decision_reason = "Kandidat ohne Namen — unzureichend belegt"
            else:
                decision = "hold"
                decision_reason = "Einzelquelle OSM (kein zweiter unabhängiger Ortsbeleg für Freigabe)"
        else:
            decision = "exclude" if not name else "hold"
            decision_reason = cat_reason

        osm_url = f"https://www.openstreetmap.org/{c['osmType']}/{c['osmId']}"
        rows.append({
            "osmType": c["osmType"],
            "osmId": c["osmId"],
            "osmUrl": osm_url,
            "name": name,
            "lat": round(c["lat"], 6) if c["lat"] is not None else "",
            "lon": round(c["lon"], 6) if c["lon"] is not None else "",
            "inLegacy": in_legacy,
            "legacyId": legacy_id,
            "category": cat,
            "curatedNameMatch": cur_match_id,
            "curatedMatchDistKm": cur_match_dist_km if cur_match_dist_km is not None else "",
            "nearLegacy250m": "; ".join(near_legacy),
            "nearestIsland": nearest_island,
            "nearestIslandKm": nearest_island_km if nearest_island_km is not None else "",
            "depthTags": json.dumps(depth_tags, ensure_ascii=False) if depth_tags else "",
            "decision": decision,
            "reason": decision_reason,
            "reviewDate": REVIEW_DATE,
            "tags": d,
        })

    if json_out:
        with open(json_out, "w", encoding="utf-8") as jf:
            json.dump(rows, jf, ensure_ascii=False, indent=2)

    fieldnames = [
        "osmType", "osmId", "osmUrl", "name", "lat", "lon", "inLegacy", "legacyId",
        "category", "curatedNameMatch", "curatedMatchDistKm", "nearLegacy250m",
        "nearestIsland", "nearestIslandKm", "depthTags", "decision", "reason", "reviewDate"
    ]
    writer = csv.DictWriter(sys.stdout, fieldnames=fieldnames, extrasaction="ignore")
    writer.writeheader()
    for r in rows:
        writer.writerow(r)

if __name__ == "__main__":
    main()
