"""Verzorgingsgebied van Liander voor de kaart: profielen/liander.json = {rep, box, gm, bu, rand}.
Gemeenten waar minstens 80% van de huishoudens in een buurt met Liander-trafo's woont tellen helemaal mee (gm).
Van de andere gemeenten alleen de buurten met trafo's (bu), behalve de buurten in ANDER_NET. rand = grenslijn, vereenvoudigd tot ~100 m.
Buurten komen van het CBS via PDOK, trafo's uit profielen/trafos_liander.json."""
import json, os, pickle, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from shapely.geometry import shape, box
from shapely.ops import unary_union
# Er staan een paar Liander-trafo's, maar de meeste gebouwen hangen aan het net van een andere netbeheerder: met alle gebouwen erop komt het model
# op 7 tot 15 keer de piek van Liander. Nesselande (Rotterdam), Industrieterrein (Deventer) en Dammekant (Bodegraven-Reeuwijk).
ANDER_NET = {'BU05991468', 'BU01500704', 'BU19010201'}
T = {k: v for k, v in json.load(open('profielen/trafos_liander.json')).items() if k not in ANDER_NET}; URL = 'https://api.pdok.nl/cbs/wijken-en-buurten-2025/ogc/v1/collections/buurten/items?f=json&limit=1000&gemeentecode='


def haal(gm):
    u, uit = URL + gm, []
    while u:
        d = json.load(urllib.request.urlopen(u, timeout=90))
        uit += [(f['properties']['buurtcode'], f['properties']['gemeentenaam'], f['properties'].get('aantal_huishoudens') or 0, f['geometry']) for f in d['features']]
        u = next((l['href'] for l in d['links'] if l['rel'] == 'next'), None)
    return gm, uit


if len(sys.argv) > 1: R = pickle.load(open(sys.argv[1], 'rb'))[0]   # eigen cache
else:
    with ThreadPoolExecutor(6) as ex: R = dict(ex.map(haal, sorted({'GM' + k[2:6] for k in T})))
gm, bu, G = [], [], []
for g, B in sorted(R.items()):
    alle = sum(max(0, b[2]) for b in B) or 1
    if sum(max(0, b[2]) for b in B if b[0] in T) / alle >= .8: gm.append(g); G += [b[3] for b in B]
    else: K = [b for b in B if b[0] in T]; bu += [b[0] for b in K]; G += [b[3] for b in K]
V = unary_union([shape(g).buffer(.0003) for g in G]).buffer(-.0003).simplify(.001)
P = list(V.geoms) if V.geom_type == 'MultiPolygon' else [V]
P = [p for p in P if p.area > 2e-5]
rond = lambda r: [[round(y, 4), round(x, 4)] for x, y in r.coords]
x0, y0, x1, y1 = V.bounds
rep = json.load(open('profielen/liander.json')).get('rep', {}) if os.path.exists('profielen/liander.json') else {}   # gemeente -> datarepo, blijft staan zolang de gemeente meedoet
mee = {g[2:] for g in gm} | {b[2:6] for b in bu}; rep = {g: r for g, r in rep.items() if g in mee}
uit = dict(rep=rep, box=[[round(y0, 3), round(x0, 3)], [round(y1, 3), round(x1, 3)]], gm=[g[2:] for g in gm], bu=bu,
           rand=[[rond(p.exterior)] + [rond(r) for r in p.interiors if box(*r.bounds).area > 1e-4] for p in P])
json.dump(uit, open('profielen/liander.json', 'w'), separators=(',', ':'))
print(len(gm), 'gemeenten', len(bu), 'losse buurten', len(P), 'vlakken', [len(p) - 1 for p in uit['rand']], 'gaten', uit['box'], os.path.getsize('profielen/liander.json'), 'bytes')
