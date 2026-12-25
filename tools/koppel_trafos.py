#!/usr/bin/env python3
"""Koppelt panden aan MSR's (trafostations) met de kabelkaart en de laadpaaldata van Liander.

  python3 tools/koppel_trafos.py --knelpunt knelpunt.csv --laadpaal laadpaal.csv \
      --pakketten ../buurtlab-data/pakketten [--gemeente GM0268] [--cache liander.pkl] [--toets]

Zonder --gemeente: Amsterdam. Met --gemeente: alleen de pakketten van die gemeente, met de kabels tot 2 km eromheen.

Schrijft ../buurtlab-data/koppeling/<buurtcode>.json. Met --toets alleen de score op laadpalen, niets schrijven.
De cache is een pickle: gebruik alleen een bestand dat dit script zelf heeft gemaakt.

Model: kosten = 60 (laadpaal) of 30 (pand) x afstand tot de kabel + route langs de laagspanningskabel
+ 100 per kast op de route - 25 x ln(capaciteit). Het station met de laagste kosten wint.
Bekende laadpalen tellen mee als extra vertrekpunt. Correctie: ligt een punt op een kabelstuk (tussen
kasten en stations) waarop alle bekende laadpalen dezelfde trafo hebben, en ligt de dichtstbijzijnde
binnen 100 m, dan geldt die trafo. Verder per pand:
- k: er eindigt een middenspanningskabel binnen 10 m, buiten een Liander-station. Aanwijzing voor een klanttrafo.
- n: nieuwbouw (vanaf 2025) op een station uit de lijst met samen minstens 50 nieuwe woningen. Het eigen station
  ontbreekt dan waarschijnlijk, dus de app hangt deze panden niet aan het gevonden station.
En per buurt l: de openbare laadpalen als [volgnummer trafo, lon 1e5, lat 1e5].
Stations buiten de lijst: de knelpuntenlijst is niet compleet. Een station op de kabelkaart zonder station uit de
lijst binnen 15 m en met minstens 5 laagspanningskabels telt mee, zonder capaciteit en piek. Het nummer volgt waar
dat kan uit de laadpaaldata.
EAN's worden alleen gebruikt om regels te groeperen, nooit bewaard.
"""
import argparse, collections, glob, gzip, json, os, pickle, re, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np, pandas as pd, shapely
from pyproj import Transformer
from scipy.cluster.hierarchy import fcluster, linkage
from scipy.optimize import linear_sum_assignment
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree

BRON = 'https://services1.arcgis.com/v6W5HAVrpgSg3vts/arcgis/rest/services/Liander_Open_Data_Elektra/FeatureServer/'
GEBIED = (108500, 474500, 136500, 496000)          # RD, Amsterdam en omgeving; met --gemeente het gebied van de pakketten
PLAATS = 'AMSTERDAM'                               # laadpalen uit deze plaats; None = alle laadpalen in het gebied
TOL, R_STATION, R_KAST = .02, 5, 1.5               # m: kabels verbinden, station en kast aan kabeleinde
KAST, CAP, START_PAAL, R_CORR = 100, 25, 101., 100
R_MS, NIEUW_VANAF, NIEUW_MIN = 10, 2025, 50
R_LIJST, MIN_LS, R_NAAM, CAP_ONB = 15, 5, 300, 400  # stations buiten de lijst: afstand, kabels, m tot hun laadpalen, kVA voor de voorkeur
naar_rd = Transformer.from_crs(4326, 28992, always_xy=True).transform
naar_ll = Transformer.from_crs(28992, 4326, always_xy=True).transform
getal = lambda s: float(s.replace(',', '.'))


def ophalen(lagen):
    def vraag(l, q):
        for t in range(6):
            try:
                j = json.load(urllib.request.urlopen(BRON + f'{l}/query', urllib.parse.urlencode(q).encode(), timeout=120))
                if 'error' in j: raise RuntimeError(j['error'])
                return j
            except Exception:
                if t == 5: raise
                time.sleep(2 * (t + 1))
    uit = {}
    for l in lagen:
        ids = sorted(vraag(l, dict(f='json', where='1=1', geometry=','.join(map(str, GEBIED)), geometryType='esriGeometryEnvelope',
                                   inSR=28992, spatialRel='esriSpatialRelIntersects', returnIdsOnly='true'))['objectIds'])
        blok = lambda k: [(f['attributes'], f['geometry']) for f in vraag(l, dict(f='json', objectIds=','.join(map(str, ids[k:k + 500])),
                          outFields='OBJECTID', outSR=28992, geometryPrecision=2))['features'] if f.get('geometry')]
        with ThreadPoolExecutor(6) as ex: uit[l] = [x for b in ex.map(blok, range(0, len(ids), 500)) for x in b]
        if len(uit[l]) < .99 * len(ids): raise SystemExit(f'laag {l}: {len(uit[l])} van {len(ids)} opgehaald')
        print('laag', l, len(uit[l]), flush=True)
    return uit


def ms_einden(D):
    """einden van middenspanningskabels die geen andere MS-kabel en geen Liander-station raken"""
    L = [np.array(p)[:, :2] for _, g in D[424] for p in g['paths'] if len(p) > 1]; ep = np.array([[l[0], l[-1]] for l in L]).reshape(-1, 2)
    e, l = shapely.STRtree([shapely.LineString(p) for p in L]).query(shapely.points(ep), predicate='dwithin', distance=.05)
    raak = np.zeros(len(ep), bool); raak[e[l != e // 2]] = True
    return ep[~raak & (cKDTree(np.array([[g['x'], g['y']] for _, g in D[642]])).query(ep)[0] >= 8)]


def in_gebied(X): return (X[:, 0] > GEBIED[0]) & (X[:, 0] < GEBIED[2]) & (X[:, 1] > GEBIED[1]) & (X[:, 1] < GEBIED[3])


def stations(pad, ms):
    K = pd.read_csv(pad, sep=';', dtype=str, encoding='utf-8-sig')
    K['nr'] = K.SUBSTATION_NAME.str.replace(' ', '')
    for a, b in (('pk', 'ANALOGVALUE_VALUE'), ('cap', 'ACTIVEPOWERLIMIT_VALUE'), ('nbl', 'ACTIVEPOWERLIMIT_VALUE_NBL')):
        K[a] = pd.to_numeric(K[b].str.replace(',', '.'), errors='coerce').fillna(0)
    k = K.groupby('nr', sort=False).agg(naam=('SUBSTATION_NAME', 'first'), straat=('STREETDETAIL_NAME', 'first'), hnr=('STREETDETAIL_NUMBER', 'first'),
        x=('POSITIONPOINT_XPOSITION', 'first'), y=('POSITIONPOINT_YPOSITION', 'first'), pk=('pk', 'sum'), cap=('cap', 'sum'), nbl=('nbl', 'sum'), n=('nr', 'size')).reset_index()
    X = np.array(naar_rd(k.x.map(getal).values, k.y.map(getal).values)).T
    b = in_gebied(X); k = k[b].reset_index(drop=True); X = X[b]
    d, i = cKDTree(ms).query(X); XK = X.copy(); XK[d <= R_LIJST] = ms[i[d <= R_LIJST]]     # ligging volgens de kaart
    return k, X, XK


def buiten_lijst(D, ms, X, L):
    """stations op de kaart die niet in de lijst staan maar wel een laagspanningsnet voeden, met hun nummer als dat uit de laadpalen volgt"""
    t = cKDTree(np.array([[p[0][:2], p[-1][:2]] for _, g in D[112] for p in g['paths'] if len(p) > 1]).reshape(-1, 2))
    E = ms[(cKDTree(X).query(ms)[0] > R_LIJST) & (np.array([len(q) for q in t.query_ball_point(ms, R_STATION)]) >= MIN_LS)]
    P = L[L.xy.notna() & ~L.lijst].groupby('s').xy.agg(lambda v: np.array(list(v))); C = np.array([np.hypot(*(E[:, None] - p[None]).transpose(2, 0, 1)).mean(1) for p in P]).reshape(len(P), len(E))
    a, b = linear_sum_assignment(np.where(C <= R_NAAM, C, 1e6)); nr = {j: P.index[i] for i, j in zip(a, b) if C[i, j] <= R_NAAM}
    return pd.DataFrame([dict(nr=nr.get(j, f'L{x:.0f}_{y:.0f}'), naam=re.sub(r'^(\d)(\d{3})(\d{3})$', r'\1 \2 \3', nr[j]) if j in nr else 'nummer onbekend',
                              straat='', hnr='', x='', y='', pk=0., cap=0., nbl=0., n=0) for j, (x, y) in enumerate(E)]), E


def lees_laadpalen(pad, k):
    """regels van openbare laadpalen in het gebied: ean (alleen om te groeperen), stationsnummer, of dat in de lijst staat, ligging"""
    L = pd.read_csv(pad, sep=';', dtype=str, encoding='utf-8-sig')
    if PLAATS: L = L[L.TOWNDETAIL_NAME == PLAATS]
    s = L.CONDUCTINGEQUIPMENT_NAME.str.extract(r'^(\d+)-')[0]; M = L[~L.POSITIONPOINT_XPOSITION.str.contains('N')]
    xy = pd.Series(list(zip(*naar_rd(M.POSITIONPOINT_XPOSITION.map(getal).values, M.POSITIONPOINT_YPOSITION.map(getal).values))), M.index)
    R = pd.DataFrame(dict(ean=L.MARKETEVALUATIONPOINT_EAN, s=s, lijst=s.isin(set(k.nr)), xy=xy.reindex(L.index)))
    if PLAATS: return R
    binnen = R.xy.map(lambda p: GEBIED[0] < p[0] < GEBIED[2] and GEBIED[1] < p[1] < GEBIED[3] if isinstance(p, tuple) else False)
    return R[binnen | R.xy.isna() & R.lijst]


def laadpalen(L, k):
    """ligging en mogelijke stations van de laadpalen waarvan beide bekend zijn"""
    nr = {s: i for i, s in enumerate(k.nr)}; Q = L.assign(t=L.s.map(nr)).groupby('ean').agg(xy=('xy', 'first'), t=('t', lambda v: frozenset(int(i) for i in v.dropna())))
    Q = Q[Q.xy.notna() & Q.t.map(len).gt(0)]; X = np.array(list(Q.xy)).reshape(-1, 2); b = in_gebied(X); return X[b], list(Q.t[b])


class Net:
    """Laagspanningsnet; laadpalen (QX) staan als knoop op hun dichtstbijzijnde kabel."""
    def __init__(s, D, XK, cap, QX, T):
        L = [np.array(p)[:, :2] for _, g in D[112] for p in g['paths'] if len(p) > 1]
        s.LS = np.array([shapely.LineString(p) for p in L]); s.LEN = shapely.length(s.LS); s.tr = shapely.STRtree(s.LS); nl = s.nl = len(L)
        ep = np.array([[l[0], l[-1]] for l in L]).reshape(-1, 2)
        e, l = s.tr.query(shapely.points(ep), predicate='dwithin', distance=TOL); m = l != e // 2; e, l = e[m], l[m]
        s.QX, s.T = QX, T; pq = shapely.points(QX)
        (qi, ql), qd = s.tr.query_nearest(pq, return_distance=True, all_matches=False); o = np.argsort(qi); s.ql, s.qoff = ql[o], qd[o]
        # knopen: beide kabeleinden, aftakpunten, laadpalen
        li = np.r_[np.arange(nl), np.arange(nl), l, s.ql]
        po = np.r_[np.zeros(nl), s.LEN, shapely.line_locate_point(s.LS[l], shapely.points(ep[e])), shapely.line_locate_point(s.LS[s.ql], pq)]
        n = s.n0 = len(li); s.qn = n - len(QX) + np.arange(len(QX)); knoop = lambda x: np.where(x % 2 == 0, x // 2, nl + x // 2)
        o = np.lexsort((po, li)); s.li, s.po, s.vlg = li[o], po[o], o; a, b = o[:-1], o[1:]; z = li[a] == li[b]
        I = [a[z], 2 * nl + np.arange(len(e))]; J = [b[z], knoop(e)]; W = [po[b[z]] - po[a[z]], np.full(len(e), .01)]
        # kabelstuk = wat verbonden is zonder door een kast of station te gaan
        i_, j_ = np.concatenate(I), np.concatenate(J)
        s.stuk = connected_components(coo_matrix((np.ones(len(i_)), (i_, j_)), shape=(n, n)), directed=False)[1]
        kt = np.array([[g['x'], g['y']] for _, g in D[643]]); t = cKDTree(ep); ns = s.ns = len(XK)
        for i, v in enumerate(t.query_ball_point(XK, R_STATION)):
            v = np.array(v, int); I.append(np.full(len(v), n + i)); J.append(knoop(v)); W.append(np.full(len(v), .01))
        ver = cKDTree(XK).query(kt)[0] >= R_STATION
        for i, v in enumerate(t.query_ball_point(kt, R_KAST)):
            if ver[i]: v = np.array(v, int); I.append(np.full(len(v), n + ns + i)); J.append(knoop(v)); W.append(np.full(len(v), KAST / 2 + .005))
        s.I, s.J, s.W = np.concatenate(I).astype(int), np.concatenate(J).astype(int), np.maximum(np.concatenate(W), 1e-3); s.N = n + ns + len(kt) + 1
        st = -CAP * np.log(np.maximum(cap, 50)); s.start = st - st.min() + 1
        s.paal = np.array([min(q, key=lambda i: np.hypot(*(XK[i] - x))) for q, x in zip(T, QX)])

    def reken(s, gebruik):
        """goedkoopste station per knoop, met de laadpalen in `gebruik` als extra vertrekpunt"""
        u = np.where(gebruik & (s.qoff < 8))[0]; v = s.N - 1
        I = np.r_[s.I, np.full(s.ns + len(u), v)]; J = np.r_[s.J, s.n0 + np.arange(s.ns), s.qn[u]]; W = np.r_[s.W, s.start, np.full(len(u), START_PAAL)]
        o = np.lexsort((W, J, I)); I, J, W = I[o], J[o], W[o]; e = np.r_[True, (I[1:] != I[:-1]) | (J[1:] != J[:-1])]
        d, p = dijkstra(coo_matrix((W[e], (I[e], J[e])), shape=(s.N, s.N)).tocsr(), directed=False, indices=v, return_predecessors=True)
        begin = np.full(s.N, -1); begin[s.n0:s.n0 + s.ns] = np.arange(s.ns); begin[s.qn[u]] = s.paal[u]; uit = np.full(s.N, -1)
        for x in np.argsort(d):
            if not np.isfinite(d[x]): break
            if x != v: uit[x] = begin[x] if p[x] == v else uit[p[x]]
        s.d, s.uit = d, uit
        g = collections.defaultdict(list); s.zeker = {}
        for q in np.where(gebruik & (s.qoff < 4))[0]: g[s.stuk[s.qn[q]]].append(q)
        for c, q in g.items():                       # alle laadpalen op het stuk eens over een trafo
            t = frozenset.intersection(*[s.T[i] for i in q])
            if len(t) == 1: s.zeker[c] = (min(t), s.QX[q])

    def kies(s, X, R, lam, ver):
        """station per punt (-1 = geen route), en of de laadpaalcorrectie geldt (kabel binnen `ver` m)"""
        pt = shapely.points(X); q, l = s.tr.query(pt, predicate='dwithin', distance=R)
        (ni, nl), nd = s.tr.query_nearest(pt, return_distance=True, all_matches=False); f = nd > R; q, l = np.r_[q, ni[f]], np.r_[l, nl[f]]
        off = shapely.distance(pt[q], s.LS[l]); pos = shapely.line_locate_point(s.LS[l], pt[q])
        # buurknopen op dezelfde kabel, links en rechts van het punt
        sl = s.li * 1e6 + s.po; j = np.clip(np.searchsorted(sl, l * 1e6 + pos), 1, len(sl) - 1)
        re_ = np.where(s.li[j] == l, j, j - 1); li_ = np.where(s.li[j - 1] == l, j - 1, j); a, b = s.vlg[li_], s.vlg[re_]
        da = s.d[a] + np.abs(pos - s.po[li_]); db = s.d[b] + np.abs(s.po[re_] - pos)
        c = np.minimum(da, db) + lam * off; k = np.where(da <= db, s.uit[a], s.uit[b]); uit = np.full(len(X), -1); corr = np.zeros(len(X), bool)
        o = np.argsort(c)[::-1]; uit[q[o]] = np.where(np.isfinite(c[o]), k[o], -1)
        o = np.argsort(off)[::-1]; bij = np.zeros(len(X), int); bij[q[o]] = o        # dichtstbijzijnde kabel
        for i in range(len(X)):
            z = s.zeker.get(s.stuk[a[bij[i]]])
            if z and off[bij[i]] < ver and np.hypot(*(z[1] - X[i]).T).min() <= R_CORR: corr[i] = True; uit[i] = z[0]
        return uit, corr


def gemeentegebied(map_, gm, rand=2000):
    """RD-rechthoek om de buurten van een gemeente, plus rand m"""
    G = [json.load(gzip.open(f))['in']['buurt']['geometry'] for f in pakketten(map_, gm)]
    B = shapely.total_bounds(shapely.transform(shapely.from_geojson([json.dumps(g) for g in G]), lambda a: np.array(naar_rd(a[:, 0], a[:, 1])).T))
    return B[0] - rand, B[1] - rand, B[2] + rand, B[3] + rand


def pakketten(map_, gm): return sorted(glob.glob(os.path.join(map_, f'BU{gm[2:]}*.json.gz')))


def main():
    global GEBIED, PLAATS
    ap = argparse.ArgumentParser(); ap.add_argument('--knelpunt', required=True); ap.add_argument('--laadpaal', required=True); ap.add_argument('--pakketten'); ap.add_argument('--gemeente', default='GM0363')
    ap.add_argument('--cache', default='liander.pkl'); ap.add_argument('--uit', default='../buurtlab-data/koppeling'); ap.add_argument('--toets', action='store_true'); A = ap.parse_args()
    if not A.toets and not A.pakketten: ap.error('--pakketten is nodig om de koppeling te schrijven')
    if A.gemeente != 'GM0363': GEBIED, PLAATS = gemeentegebied(A.pakketten, A.gemeente), None
    D = pickle.load(open(A.cache, 'rb')) if os.path.exists(A.cache) else {}
    mist = [l for l in (642, 643, 112, 424) if l not in D]      # MS-stations, LS-kasten, LS-kabels, MS-kabels
    if mist: D.update(ophalen(mist)); pickle.dump(D, open(A.cache, 'wb'))
    kaart = np.array([[g['x'], g['y']] for _, g in D[642]]); k, X0, XK = stations(A.knelpunt, kaart); LP = lees_laadpalen(A.laadpaal, k); lijst = len(k)
    kx, E = buiten_lijst(D, kaart, X0, LP); k = pd.concat([k, kx], ignore_index=True); X0, XK = np.r_[X0, E], np.r_[XK, E]; QX, T = laadpalen(LP, k)
    net = Net(D, XK, np.where(k.n > 0, k.cap, CAP_ONB), QX, T); dicht = cKDTree(X0)
    print(lijst, 'stations uit de lijst,', len(k) - lijst, 'erbuiten,', len(QX), 'laadpalen,', net.nl, 'kabels', flush=True)
    if A.toets:                                    # laadpalen binnen 25 m van elkaar blijven samen, 10 groepen
        cl = fcluster(linkage(QX, 'single'), 25, 'distance'); f = np.random.default_rng(4).integers(0, 10, cl.max() + 1)[cl]
        for naam, inst in (('laadpaalinstelling', (15, 60, 8)), ('pandinstelling', (30, 30, 20))):
            p = np.zeros(len(QX), int); c = np.zeros(len(QX), bool)
            for v in range(10): net.reken(f != v); m = f == v; p[m], c[m] = net.kies(QX[m], *inst)
            p = np.where(p < 0, dicht.query(QX)[1], p); ok = np.array([a in t for a, t in zip(p, T)])
            bu = np.array([min(t) >= lijst for t in T])
            print(f'{naam}: {100 * ok.mean():.1f}% juist van {len(ok)}; station in de lijst {100 * ok[~bu].mean():.1f}% (n {(~bu).sum()}), erbuiten {100 * ok[bu].mean():.1f}% (n {bu.sum()}); correctie geldt bij {c.sum()}, daarvan {100 * ok[c].mean():.1f}% juist', flush=True)
        return
    net.reken(np.ones(len(QX), bool)); som = collections.Counter(); P, XX, SN, grens = [], [], [], {}; pand = lambda s: (re.search(r'\d{16}', str(s)) or [str(s)])[0]
    ms = shapely.STRtree(shapely.points(ms_einden(D))); klant, bouwjaar, woningen = set(), {}, {}; weg = re.compile('ingetrokken|niet gerealiseerd|ten onrechte|gesloopt', re.I)
    for f in pakketten(A.pakketten, A.gemeente):
        code = os.path.basename(f).split('.')[0]; punten = collections.Counter(); won = collections.Counter(); inv_ = json.load(gzip.open(f))['in']; grens[code] = inv_['buurt']['geometry']; straat = {}
        for v in inv_['vbos']:
            if v.get('geometry'):
                for p in v['properties'].get('pand') or []: punten[(pand(p), *v['geometry']['coordinates'][:2])] += 1; straat[tuple(v['geometry']['coordinates'][:2])] = v['properties'].get('openbare_ruimte_naam') or ''
                if v['properties'].get('pand') and str(v['properties'].get('gebruiksdoel')).startswith('woonfunctie') and not weg.search(v['properties'].get('status') or ''): won[pand(v['properties']['pand'][0])] += 1
        for p, n in won.items(): woningen[p] = max(n, woningen.get(p, 0))
        pn = [p for p in inv_['pands'] if p.get('geometry')]; ids = [pand(p['properties']['identificatie']) for p in pn]
        for i, p in zip(ids, pn): bouwjaar[i] = int(p['properties'].get('bouwjaar') or 0)
        vorm = shapely.transform(shapely.from_geojson([json.dumps(p['geometry']) for p in pn]), lambda a: np.array(naar_rd(a[:, 0], a[:, 1])).T)
        if len(pn): klant |= {ids[i] for i in ms.query(vorm, predicate='dwithin', distance=R_MS)[0]}
        for (p, x, y), n in punten.items(): P.append((code, p, n)); XX.append((x, y)); SN.append(straat.get((x, y), ''))
    XX = np.array(naar_rd(*np.array(XX).T)).T; u, inv = np.unique(np.round(XX, 1), axis=0, return_inverse=True); inv = inv.ravel(); print(len(P), 'adrespunten,', len(u), 'uniek', flush=True)
    r = [net.kies(u[i:i + 20000], 30, 30, 20) for i in range(0, len(u), 20000)]; w = np.concatenate([a for a, _ in r]); c = np.concatenate([b for _, b in r])
    som['punten zonder route'] = int((w < 0)[inv].sum()); w = np.where(w < 0, dicht.query(u)[1], w); som['adrespunten op station buiten de lijst'] = int((w[inv] >= lijst).sum())
    stem = collections.defaultdict(lambda: collections.defaultdict(collections.Counter)); cor = collections.defaultdict(set)
    for (code, p, n), i in zip(P, inv):
        stem[code][p][int(w[i])] += n
        if c[i]: cor[code].add((p, int(w[i])))
    k.loc[lijst:, 'straat'] = np.array(SN)[cKDTree(XX).query(XK[lijst:])[1]]              # stations buiten de lijst: dichtstbijzijnde straat
    ll = np.array(naar_ll(*XK.T)).T; tekst = lambda s: s if isinstance(s, str) else ''
    rij = lambda t: [k.nr[t], round(ll[t][0] * 1e5), round(ll[t][1] * 1e5), round(k.cap[t]), round(k.nbl[t]), round(k.pk[t]),
                     f'{k.naam[t]} · {(tekst(k.straat[t]).title() if k.n[t] else k.straat[t])} {tekst(k.hnr[t])}'.strip(), int(k.n[t])]
    os.makedirs(A.uit, exist_ok=True)
    keuze = {code: {p: t.most_common(1)[0][0] for p, t in S.items()} for code, S in stem.items()}; per = collections.Counter()
    nw = {p: t for K_ in keuze.values() for p, t in K_.items() if bouwjaar.get(p, 0) >= NIEUW_VANAF}
    for p, t in nw.items(): per[t] += woningen.get(p, 0) if t < lijst else 0
    # openbare laadpalen per buurt; zonder ligging: bij hun station
    G = LP.assign(t=LP.s.map({s: i for i, s in enumerate(k.nr)})).groupby('ean').agg(xy=('xy', 'first'), t=('t', lambda v: sorted({int(i) for i in v.dropna()}))); G = G[G.xy.notna() | G.t.map(len).gt(0)]
    LX = np.array([x if isinstance(x, tuple) else tuple(XK[t[0]]) for x, t in zip(G.xy, G.t)]).reshape(-1, 2); gok = net.kies(LX, 30, 30, 20)[0]; gok = np.where(gok < 0, dicht.query(LX)[1], gok)
    LT = [min(t, key=lambda i: np.hypot(*(XK[i] - x))) if t else int(g) for t, x, g in zip(G.t, LX, gok)]; codes = list(grens)
    vlak = shapely.transform(shapely.from_geojson([json.dumps(grens[c]) for c in codes]), lambda a: np.array(naar_rd(a[:, 0], a[:, 1])).T); a, b = shapely.STRtree(vlak).query(shapely.points(LX), predicate='intersects')
    paal = collections.defaultdict(list); som['laadpalen'] = len(G); LL = np.array(naar_ll(*LX.T)).T
    for i, j in dict(zip(a, b)).items(): paal[codes[j]].append((LT[i], round(LL[i][0] * 1e5), round(LL[i][1] * 1e5)))
    for code, keus in keuze.items():
        ts = sorted(set(keus.values()) | {t for t, _, _ in paal[code]}); ix = {t: i for i, t in enumerate(ts)}
        # p: pand -> volgnummer in t; negatief (-1 = nummer 0) als de trafo uit laadpaaldata volgt
        uit = dict(v=1, t=[rij(t) for t in ts], p={p: (-1 - ix[t] if (p, t) in cor[code] else ix[t]) for p, t in sorted(keus.items())})
        uit['k'] = sorted(p for p in keus if p in klant); uit['n'] = sorted(p for p, t in keus.items() if p in nw and per[t] >= NIEUW_MIN and (p, t) not in cor[code])
        uit['l'] = [[ix[t], x, y] for t, x, y in sorted(paal[code])]
        json.dump(uit, open(os.path.join(A.uit, code + '.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
        som['buurten'] += 1; som['panden'] += len(keus); som['laadpalen in een buurt'] += len(uit['l']); som['MS-kabel'] += len(uit['k']); som['nieuwbouw apart'] += len(uit['n']); som['panden via laadpaal'] += sum((p, t) in cor[code] for p, t in keus.items())
    print(dict(som))


if __name__ == '__main__': main()
