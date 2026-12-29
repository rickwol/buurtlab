#!/usr/bin/env python3
"""Woningen waar een auto op eigen grond aan de straat kan staan, per pand.

  python3 tools/eigenplek.py --pakketten ../buurtlab-data/pakketten --gemeente GM0268 [--cache kadaster] [--uit ../buurtlab-data/verbruik]

Vult ../buurtlab-data/verbruik/<buurtcode>.json aan met "o": de panden met een eigen plek. Draai het dus na registerverbruik.py.
Bronnen: Kadastrale kaart (perceelgrenzen, via PDOK, CC BY 4.0; geen eigenaren); BAG en de wegen uit de BGT (in de buurtpakketten).

Een eengezinswoning (hooguit drie woningen in een pand) heeft een eigen plek als er op haar perceel een rechthoek van BREED x DIEP m past:
- haaks op de perceelgrens en vrij van gebouwen,
- met recht voor die grens een weg, op hooguit AFSTAND m: 3 m bij een rijwoning, een stoep dus, en 10 m bij vrijstaand en twee-onder-een-kap,
- voor of naast de woning, gezien vanaf de dichtstbijzijnde weg. Een achtertuin telt niet mee.
Bij een rij telt alleen een woning met een eigen perceel. Vrijstaand of twee-onder-een-kap op meer dan RUIM m2 telt altijd mee, ook ver van de weg.
Het gaat om ruimte: of er nu een oprit ligt, is niet bekend. Een voortuin die diep genoeg is, telt dus mee.
"""
import argparse, collections, glob, gzip, json, os, re, sys, time, urllib.request, zipfile
import numpy as np, pyproj, shapely
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

BREED, DIEP = 3., 5.5                    # m
AFSTAND = {'rij': 3., 'vrij': 10.}       # m tussen perceelgrens en weg, haaks op de grens
RUIM = 800                               # m2
STAP, NAUW = .5, .25                     # m: verschuiving van de rechthoek langs de grens; onnauwkeurigheid van de perceelgrens
WEG = re.compile('ingetrokken|niet gerealiseerd|ten onrechte|gesloopt', re.I)
KAD = 'https://api.pdok.nl/kadaster/brk-kadastrale-kaart/download/v5_0'
RD = pyproj.Transformer.from_crs(4326, 28992, always_xy=True)


def vraag(url, data=None):
    for k in range(6):
        try: return urllib.request.urlopen(urllib.request.Request(url, data and json.dumps(data).encode(), {'Content-Type': 'application/json'}), timeout=600)
        except OSError as e: print('  opnieuw:', e, flush=True); time.sleep(5 * 2 ** k)
    sys.exit('PDOK geeft geen antwoord')


def woningen(f):
    """eengezinswoningen in een buurtpakket: pand, ring (RD), type zoals in app.js; en alle panden en wegen (RD)"""
    D = json.load(gzip.open(f)); I = D['in']; vlak = shapely.from_geojson(json.dumps(I['buurt']['geometry'])); shapely.prepare(vlak); g = I['buurt']['geometry']
    ring = (g['coordinates'][0] if g['type'] == 'MultiPolygon' else g['coordinates'])[0]; n = collections.Counter()
    for v in I['vbos']:
        q = v['properties']
        if not q.get('pand') or not v.get('geometry') or WEG.search(q.get('status') or '') or re.split('[,;]', q.get('gebruiksdoel') or '')[0].strip() != 'woonfunctie': continue
        if shapely.contains_xy(vlak, *v['geometry']['coordinates'][:2]): n[(re.search(r'\d{16}', str(q['pand'][0])) or [''])[0]] += 1
    R = {}
    for p in I['pands']:
        q = p['properties']; h = p.get('geometry')
        if h and not WEG.search(q.get('status') or ''): R[re.search(r'\d{16}', str(q['identificatie']))[0]] = np.array((h['coordinates'] if h['type'] == 'Polygon' else h['coordinates'][0])[0])[:, :2]
    ids = list(R); xy = np.concatenate([R[i] for i in ids]) if ids else np.zeros((0, 2)); wie = np.repeat(np.arange(len(ids)), [len(R[i]) for i in ids]); rd = np.column_stack(RD.transform(xy[:, 0], xy[:, 1]))
    panden = shapely.buffer(shapely.polygons(shapely.linearrings(rd, indices=wie)), 0) if ids else np.array([], object)
    # rijen: panden met minstens twee gedeelde hoekpunten
    een = np.array([0 < n.get(i, 0) < 4 for i in ids]); m = een[wie]; hoek = np.unique(np.column_stack([np.round(xy[m] * 1e6).astype(np.int64), wie[m]]), axis=0); S = collections.defaultdict(list)
    for a, b, k in hoek: S[a, b].append(k)
    paar = collections.Counter((a, b) for l in S.values() for i, a in enumerate(l) for b in l[i + 1:]); P = np.array([p for p, c in paar.items() if c >= 2]).reshape(-1, 2)
    rij = connected_components(coo_matrix((np.ones(len(P)), (P[:, 0], P[:, 1])), (len(ids),) * 2), directed=False)[1]; w = np.array([n.get(i, 0) for i in ids]) * een
    vrij = (np.bincount(rij, w)[rij] <= 2) & (np.bincount(rij, een)[rij] <= 2) if ids else een
    # de wegen staan in meters vanaf een vast punt in de buurt, zoals XY in app.js
    lat = np.mean([p[1] for p in ring]); kx, ky = 111320 * np.cos(lat * np.pi / 180), 110574; naar = lambda x: np.column_stack(RD.transform(ring[0][0] + x[:, 0] / kx, lat + x[:, 1] / ky))
    W = [shapely.Polygon(q[0], q[1:]) for q in ((D.get('geo') or {}).get('bgt') or {}).get('weg', []) if len(q[0]) >= 4]
    return ids, panden, np.where(een)[0], vrij, shapely.buffer(shapely.transform(np.array(W, object), naar), 0) if W else np.array([], object)


def percelen(gm, pand, punt, cache):
    """het kadastrale perceel onder elk punt (het kleinste, als er meer zijn): nummer per punt en de grenzen in cm"""
    f = cache and os.path.join(cache, gm + '.npz')
    if f and os.path.exists(f):
        z = np.load(f); return dict(zip(z['pand'].tolist(), z['k'].tolist())), z['R'], z['XY']
    h = shapely.convex_hull(shapely.multipoints(shapely.get_coordinates(punt))).buffer(100).simplify(30)
    j = json.load(vraag(KAD + '/full/custom', dict(featuretypes=['perceel'], format='gml', geofilter='POLYGON((' + ','.join(f'{x:.0f} {y:.0f}' for x, y in h.exterior.coords) + '))')))
    while (s := json.load(vraag('https://api.pdok.nl' + j['_links']['status']['href']))).get('status') != 'COMPLETED': time.sleep(3)
    zipf = (f or gm) + '.zip'; boom = shapely.STRtree(punt); beste, opp, G, rest = np.full(len(punt), -1), np.full(len(punt), np.inf), [], b''; ex = re.compile(rb'<gml:exterior><gml:LinearRing><gml:posList>([^<]+)</gml:posList>')
    with vraag('https://api.pdok.nl' + s['_links']['download']['href']) as r, open(zipf, 'wb') as o:
        while c := r.read(1 << 20): o.write(c)
    with zipfile.ZipFile(zipf) as Z, Z.open(Z.namelist()[0]) as F:
        while True:
            c = F.read(48 << 20); d = rest + c; A = [np.array(m[1].split(), float).reshape(-1, 2) for m in ex.finditer(d)]
            if A:
                P = shapely.polygons(shapely.linearrings(np.concatenate(A), indices=np.repeat(np.arange(len(A)), [len(a) for a in A]))); a, b = boom.query(P, predicate='intersects'); ar = shapely.area(P)
                for i, k in zip(a, b):
                    if ar[i] < opp[k]: opp[k] = ar[i]; beste[k] = len(G) + i
                nodig = set(a.tolist()); G += [A[i] if i in nodig else None for i in range(len(A))]
            i = d.rfind(b'</gml:posList>'); rest = d[i + 14:] if i >= 0 else d
            if not c: break
    os.remove(zipf); u, k = np.unique(beste, return_inverse=True)
    if len(u) and u[0] < 0: u, k = u[1:], k - 1
    R = np.r_[0, np.cumsum([len(G[i]) for i in u])].astype(np.int32); XY = np.round(np.concatenate([G[i] for i in u]) * 100).astype(np.int32)
    if f: np.savez_compressed(f, pand=np.array(pand, 'U16'), k=k.astype(np.int32), R=R, XY=XY)
    return dict(zip(pand, k.tolist())), R, XY


def past(G, alle, vrij, per, P, weg):
    """per woning (vlak G, type, perceelnummer per in P): is er een eigen plek?"""
    n, een = len(G), np.bincount(per, minlength=len(P))[per]; uit = vrij & (shapely.area(P)[per] > RUIM); mee = np.zeros(len(P), bool); mee[per[vrij | (een == 1)]] = True
    if not len(weg) or not mee.any(): return uit
    # kandidaten: rechthoeken langs elke rechte perceelgrens in de buurt van een weg
    r = shapely.get_exterior_ring(P); xy, i = shapely.get_coordinates(r, return_index=True); a, b, wie = xy[:-1], xy[1:], i[:-1]; l = np.hypot(*(b - a).T); ok = (wie == i[1:]) & mee[wie] & (l >= BREED); a, b, i, l = a[ok], b[ok], wie[ok], l[ok]
    boom = shapely.STRtree(weg); ok = np.zeros(len(l), bool); ok[boom.query(shapely.linestrings(np.stack([a, b], 1)), predicate='dwithin', distance=max(AFSTAND.values()))[0]] = True; a, b, i, l = a[ok], b[ok], i[ok], l[ok]
    if not len(l): return uit
    v = (b - a) / l[:, None]; nrm = np.column_stack([-v[:, 1], v[:, 0]]) * np.where(shapely.is_ccw(r)[i], 1, -1)[:, None]
    m = np.minimum(((l - BREED) / STAP).astype(int) + 1, 40); k = np.repeat(np.arange(len(l)), m); t = (np.arange(m.sum()) - np.repeat(np.r_[0, np.cumsum(m)[:-1]], m)) * ((l - BREED) / np.maximum(m - 1, 1))[k]
    p = a[k] + v[k] * t[:, None] + nrm[k] * .05; q = p + v[k] * BREED; R = shapely.polygons(np.stack([p, q, q + nrm[k] * DIEP, p + nrm[k] * DIEP, p], 1))
    ruim = shapely.buffer(P, NAUW); shapely.prepare(ruim); ok = shapely.covers(ruim[i[k]], R); k, p, R = k[ok], p[ok], R[ok]
    if not len(R): return uit
    leeg = np.ones(len(R), bool); leeg[shapely.STRtree(shapely.buffer(alle, -.15)).query(R, predicate='intersects')[0]] = False; k, p, R = k[leeg], p[leeg], R[leeg]
    # bij welke woning hoort de rechthoek? Staan er meer op het perceel, dan bij de dichtstbijzijnde, hooguit 12 m verder
    h = np.full(len(P), -1); h[per] = np.arange(n); h = h[i[k]]; meer = np.where(een[h] > 1)[0]
    if len(meer): b = shapely.STRtree(G).nearest(R[meer]); h[meer] = np.where((per[b] == i[k][meer]) & (shapely.distance(R[meer], G[b]) <= 12), b, -1)
    ok = (h >= 0) & (vrij[h] | (een[h] == 1)); h, k, p, R = h[ok], k[ok], p[ok], R[ok]
    if not len(R): return uit
    # voor, naast of achter: gezien in de richting van de dichtstbijzijnde weg
    c = shapely.get_coordinates(shapely.centroid(G)); f = shapely.get_coordinates(shapely.shortest_line(G, weg[boom.nearest(G)])).reshape(-1, 2, 2); f = f[:, 1] - f[:, 0]; w = np.hypot(*f.T); f = np.where(w[:, None] > .05, f / np.maximum(w, .05)[:, None], 0)
    e = shapely.get_coordinates(shapely.get_exterior_ring(shapely.oriented_envelope(G))).reshape(-1, 5, 2)[:, :4] - c[:, None]; breed = abs(e[:, :, 0] * f[:, 1, None] - e[:, :, 1] * f[:, 0, None]).max(1); diep = abs((e * f[:, None]).sum(2)).max(1)
    s = shapely.get_coordinates(shapely.centroid(R)) - c[h]; lang = (s * f[h]).sum(1); dwars = abs(s[:, 0] * f[h, 1] - s[:, 1] * f[h, 0]); ok = (lang > 0) | (dwars > breed[h] + .5) & (abs(lang) < diep[h] + 2.5); h, k, p = h[ok], k[ok], p[ok]
    if not len(h): return uit
    # recht vooruit ligt binnen AFSTAND een weg
    mid = p + v[k] * BREED / 2; L = shapely.linestrings(np.stack([mid, mid - nrm[k] * np.where(vrij[h], AFSTAND['vrij'], AFSTAND['rij'])[:, None]], 1)); uit[h[boom.query(L, predicate='intersects')[0]]] = True; return uit


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--pakketten', required=True); ap.add_argument('--gemeente', required=True); ap.add_argument('--cache'); ap.add_argument('--uit', default='../buurtlab-data/verbruik'); A = ap.parse_args(); t = time.time()
    B = {os.path.basename(f)[:10]: woningen(f) for f in sorted(glob.glob(os.path.join(A.pakketten, f'BU{A.gemeente[2:]}*.json.gz')))}; pand, punt = [], []
    for ids, G, e, _, _ in B.values(): pand += [ids[i] for i in e]; punt.append(shapely.point_on_surface(G[e]))
    K, R, XY = percelen(A.gemeente, pand, np.concatenate(punt), A.cache) if pand else ({}, None, None); som = collections.Counter()
    for b, (ids, G, e, vrij, weg) in B.items():
        u = os.path.join(A.uit, b + '.json'); e = np.array([i for i in e if K.get(ids[i], -1) >= 0], int)
        if not os.path.exists(u): continue
        if len(e):
            uk, per = np.unique([K[ids[i]] for i in e], return_inverse=True); P = shapely.buffer(np.array([shapely.Polygon(XY[R[k]:R[k + 1]] / 100) for k in uk], object), 0)
            P = shapely.simplify(np.array([max(getattr(p, 'geoms', [p]), key=lambda x: x.area) for p in P], object), .15); ja = past(G[e], G, vrij[e], per, P, weg)
        else: ja = np.zeros(0, bool)
        D = json.load(open(u)); D['o'] = [ids[i] for i in e[ja]]; json.dump(D, open(u, 'w'), separators=(',', ':'), ensure_ascii=False)
        som['vrij'] += int(vrij[e].sum()); som['rij'] += int((~vrij[e]).sum()); som['vrij, plek'] += int((ja & vrij[e]).sum()); som['rij, plek'] += int((ja & ~vrij[e]).sum())
    print(A.gemeente, len(B), 'buurten;', ', '.join(f'{k} {v}' for k, v in som.items()), 'panden;', round(time.time() - t), 's', flush=True)


if __name__ == '__main__': main()
