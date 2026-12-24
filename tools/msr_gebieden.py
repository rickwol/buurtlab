#!/usr/bin/env python3
"""Voedingsgebied per MSR voor de kaart op het eerste scherm.

  python3 tools/msr_gebieden.py --pakketten ../buurtlab-data/pakketten

Leest ../buurtlab-data/koppeling (draai eerst koppel_trafos.py) en de panden uit de buurtpakketten. Schrijft ../buurtlab-data/msr_gebieden/<gemeentecode>.json;
een MSR staat bij de gemeente met de meeste van zijn panden. Per bestand:
per MSR [nummer, naam, lon 1e5, lat 1e5, capaciteit kW, NBL kW, piek kW, aantal transformatoren, buurtcodes, woningen, vlakken].
Vlakken: lijst van polygonen, elk een lijst van ringen, elk [dlon, dlat, ...] in 1e5 graden ten opzichte van het station.
Het gebied is getekend rond de panden die het model aan de MSR hangt (dichtstbijzijnde pand, hooguit 25 m eromheen). Het is dus een schatting,
geen kaart van Liander. Nieuwbouw zonder bekende trafo valt erbuiten."""
import argparse, collections, glob, gzip, json, os, sys
import numpy as np, shapely
from pyproj import Transformer
from scipy.spatial import Voronoi
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from registerverbruik import adressen

RAND, STAP, GROF = 25, 8, 1.5         # m: rand om de panden, afstand tussen punten op de gevel, vereenvoudiging
naar_rd = Transformer.from_crs(4326, 28992, always_xy=True).transform
naar_ll = Transformer.from_crs(28992, 4326, always_xy=True).transform


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--pakketten', required=True); ap.add_argument('--gemeente', default='', help='alleen deze gemeente'); ap.add_argument('--uit', default='../buurtlab-data/msr_gebieden'); A = ap.parse_args()
    V = adressen(A.pakketten, A.gemeente); V = V[[os.path.exists(f'../buurtlab-data/koppeling/{b}.json') for b in V.buurt]]; nodig = {b: set(g) for b, g in V.groupby('buurt').pand}
    T, van, codes, won = {}, {}, collections.defaultdict(collections.Counter), collections.Counter()
    wt = V[V.f == ''].groupby(['buurt', 'pand']).size()
    for b, panden in nodig.items():
        K = json.load(open(f'../buurtlab-data/koppeling/{b}.json')); nieuw = set(K['n'])
        for p in panden:
            i = K['p'].get(p)
            if i is None or p in nieuw: continue
            t = K['t'][i if i >= 0 else -1 - i]; T[t[0]] = t; van[p] = t[0]; codes[t[0]][b] += 1; won[t[0]] += int(wt.get((b, p), 0))
    vorm = {}
    for f in glob.glob(os.path.join(A.pakketten, f'BU{A.gemeente[2:]}*.json.gz')):
        for q in json.load(gzip.open(f))['in']['pands']:
            p = str(q['properties']['identificatie'])[-16:]
            if p in van and p not in vorm and q.get('geometry'): vorm[p] = json.dumps(q['geometry'])
    ids = list(vorm); G = shapely.make_valid(shapely.transform(shapely.from_geojson([vorm[p] for p in ids]), lambda a: np.array(naar_rd(a[:, 0], a[:, 1])).T)); nr = list(T); ix = {m: i for i, m in enumerate(nr)}
    klein = shapely.buffer(G, -.6); klein = np.where(shapely.is_empty(klein), shapely.centroid(G), klein)
    X, k = shapely.get_coordinates(shapely.segmentize(klein, STAP), return_index=True); X, u = np.unique(np.round(X, 1), axis=0, return_index=True); m = np.array([ix[van[p]] for p in ids])[k[u]]
    print(len(T), 'MSR\'s,', len(ids), 'panden,', len(X), 'punten', flush=True)
    vo = Voronoi(np.r_[X, X.mean(0) + 1e5 * np.array([[1, 1], [1, -1], [-1, 1], [-1, -1]])]); deel = collections.defaultdict(list); groep = collections.defaultdict(list)
    for i in range(len(X)): deel[m[i]].append(shapely.Polygon(vo.vertices[vo.regions[vo.point_region[i]]]))
    for g, p in zip(G, ids): groep[ix[van[p]]].append(g)
    uit = []
    for i, n in enumerate(nr):
        t = T[n]; g = shapely.intersection(shapely.union_all(np.array(deel[i])), shapely.buffer(shapely.union_all(np.array(groep[i])), RAND)); g = shapely.simplify(shapely.buffer(shapely.buffer(g, 1), -1), GROF)
        vl = [[np.round(np.c_[naar_ll(*np.array(r.coords).T)] * 1e5).astype(int) - t[1:3] for r in (p.exterior, *p.interiors) if shapely.Polygon(r).area > 60] for p in shapely.get_parts(g) if p.geom_type == 'Polygon' and p.area > 60]
        if not vl: vl = [[np.array([[-30, -20], [30, -20], [30, 20], [-30, 20], [-30, -20]])]]    # geen pandvorm bekend: blokje bij het station
        uit.append([n, t[6], *t[1:6], t[7], [c for c, _ in codes[n].most_common()], won[n], [[r.ravel().tolist() for r in p] for p in vl if p]])
    per = collections.defaultdict(list); os.makedirs(A.uit, exist_ok=True)
    for r in sorted(uit): per['GM' + r[8][0][2:6]].append(r)
    for g, L in per.items():
        f = os.path.join(A.uit, g + '.json'); json.dump(dict(v=1, m=L), open(f, 'w'), ensure_ascii=False, separators=(',', ':')); print(g, len(L), 'gebieden,', sum(r[9] for r in L), 'woningen,', round(os.path.getsize(f) / 1e6, 2), 'MB')


if __name__ == '__main__': main()
