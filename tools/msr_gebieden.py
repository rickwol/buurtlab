#!/usr/bin/env python3
"""Voedingsgebied per MSR voor de kaart op het eerste scherm.

  python3 tools/msr_gebieden.py --gemeente GM0268 [--data ../buurtlab-data ../buurtlab-data-2 ...]

Leest koppeling/ (draai eerst koppel_trafos.py voor alle gemeenten) en de panden uit de buurtpakketten van alle datarepo's. Schrijft
msr_gebieden/<gemeentecode>.json in de repo van de gemeente. Een MSR die ook panden in een buurgemeente voedt, telt met al zijn panden mee
en staat alleen bij de gemeente met de meeste daarvan. Per bestand:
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


DATA = ['../buurtlab-data', '../buurtlab-data-2', '../buurtlab-data-3', '../buurtlab-data-4']


def vereen(L):
    try: return shapely.union_all(np.array(L))
    except shapely.errors.GEOSException: return shapely.union_all(shapely.make_valid(np.array(L)), grid_size=.01)   # afrondingsfout in de geometrie


def msr_index(data):
    """per buurt met koppeling en pakket: repo en stations"""
    uit = {}
    for d in data:
        for f in glob.glob(d + '/koppeling/BU*.json'):
            b = os.path.basename(f)[:10]
            if os.path.exists(f'{d}/pakketten/{b}.json.gz'): uit[b] = (d, {t[0] for t in json.load(open(f))['t']})
    return uit


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--gemeente', required=True); ap.add_argument('--data', nargs='+', default=DATA); A = ap.parse_args()
    # buurten van de gemeente, plus de buurten elders die aan een van haar stations hangen
    wie = msr_index(A.data); eigen = [b for b in wie if b[2:6] == A.gemeente[2:]]; stations = set().union(*[wie[b][1] for b in eigen]); B = {b: d for b, (d, t) in wie.items() if b in set(eigen) or t & stations}
    V = adressen([f'{d}/pakketten/{b}.json.gz' for b, d in sorted(B.items())]); nodig = {b: set(g) for b, g in V.groupby('buurt').pand}
    T, van, codes, won = {}, {}, collections.defaultdict(collections.Counter), collections.Counter()
    wt = V[V.f == ''].groupby(['buurt', 'pand']).size()
    for b, panden in nodig.items():
        K = json.load(open(f'{B[b]}/koppeling/{b}.json')); nieuw = set(K['n'])
        for p in panden:
            i = K['p'].get(p)
            if i is None or p in nieuw: continue
            t = K['t'][i if i >= 0 else -1 - i]
            if t[0] not in stations: continue            # buurgemeente: alleen de gedeelde stations
            T[t[0]] = t; van[p] = t[0]; codes[t[0]][b] += 1; won[t[0]] += int(wt.get((b, p), 0))
    vorm = {}
    for b, d in B.items():
        f = f'{d}/pakketten/{b}.json.gz'
        for q in json.load(gzip.open(f))['in']['pands']:
            p = str(q['properties']['identificatie'])[-16:]
            if p in van and p not in vorm and q.get('geometry'): vorm[p] = json.dumps(q['geometry'])
    ids = list(vorm); G = shapely.make_valid(shapely.transform(shapely.from_geojson([vorm[p] for p in ids]), lambda a: np.array(naar_rd(a[:, 0], a[:, 1])).T)); nr = list(T); ix = {m: i for i, m in enumerate(nr)}
    klein = shapely.buffer(G, -.6); klein = np.where(shapely.is_empty(klein), shapely.centroid(G), klein)
    X, k = shapely.get_coordinates(shapely.segmentize(klein, STAP), return_index=True); X, u = np.unique(np.round(X, 1), axis=0, return_index=True); m = np.array([ix[van[p]] for p in ids])[k[u]]
    print(len(T), 'MSR\'s,', len(ids), 'panden,', len(X), 'punten', flush=True)
    vo = Voronoi(np.r_[X, X.mean(0) + 1e5 * np.array([[1, 1], [1, -1], [-1, 1], [-1, -1]])]); groep = collections.defaultdict(list)
    o = np.argsort(m, kind='stable'); van_ = np.searchsorted(m[o], np.arange(len(nr) + 1))         # punten per station; vlakken pas maken als ze nodig zijn
    for g, p in zip(G, ids): groep[ix[van[p]]].append(g)
    uit = []
    for i, n in enumerate(nr):
        t = T[n]; g = shapely.intersection(vereen([shapely.Polygon(vo.vertices[vo.regions[vo.point_region[j]]]) for j in o[van_[i]:van_[i + 1]]]), shapely.buffer(vereen(groep[i]), RAND)); g = shapely.simplify(shapely.buffer(shapely.buffer(g, 1), -1), GROF)
        vl = [[np.round(np.c_[naar_ll(*np.array(r.coords).T)] * 1e5).astype(int) - t[1:3] for r in (p.exterior, *p.interiors) if shapely.Polygon(r).area > 60] for p in shapely.get_parts(g) if p.geom_type == 'Polygon' and p.area > 60]
        if not vl: vl = [[np.array([[-30, -20], [30, -20], [30, 20], [-30, 20], [-30, -20]])]]    # geen pandvorm bekend: blokje bij het station
        uit.append([n, t[6], *t[1:6], t[7], [c for c, _ in codes[n].most_common()], won[n], [[r.ravel().tolist() for r in p] for p in vl if p]])
    # gemeente met de meeste panden; bij gelijke stand de laagste code
    def thuis(r):
        n = collections.Counter()
        for c, a in codes[r[0]].items(): n['GM' + c[2:6]] += a
        return min(n, key=lambda g: (-n[g], g))
    L = [r for r in sorted(uit) if thuis(r) == A.gemeente]; d = B[eigen[0]] if eigen else A.data[0]; os.makedirs(d + '/msr_gebieden', exist_ok=True)
    f = f'{d}/msr_gebieden/{A.gemeente}.json'; json.dump(dict(v=1, m=L), open(f, 'w'), ensure_ascii=False, separators=(',', ':'))
    print(A.gemeente, len(L), 'gebieden,', sum(r[9] for r in L), 'woningen,', sum(len({c[2:6] for c in r[8]}) > 1 for r in L), 'over een gemeentegrens,', round(os.path.getsize(f) / 1e6, 2), 'MB')


if __name__ == '__main__': main()
