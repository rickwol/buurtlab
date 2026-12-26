#!/usr/bin/env python3
"""Maakt per buurt de laagspanningsroutes van trafo naar gebouwen, voor de stroomanimatie in de app.

  python3 tools/kabelroutes.py --koppeling ../buurtlab-data/koppeling --pakketten ../buurtlab-data/pakketten \
      --gemeente GM0392 [--cache liander.pkl] [--uit ../buurtlab-data/kabels]

Data: de kabelkaart van Liander (open data, CC BY 4.0: stations, kasten en laagspanningskabels), de adressen uit de BAG in de
buurtpakketten en de koppeling van pand aan trafo uit koppel_trafos.py. De koppeling zelf verandert hier niet.

Bewerking: per station de goedkoopste route langs de kabels naar elk pand en elke openbare laadpaal dat eraan hangt, met dezelfde kosten als
in koppel_trafos.py (lengte + 100 per kast + 30 x afstand tot de kabel) en niet door een ander station heen. Alle routes van een
station samen vormen een boom. Bochten kleiner dan TOL_VORM vervallen. Panden zonder kabelroute vallen hier weg.
De app verbindt een gebouw met een rechte lijn met de kabels van zijn station, tot 100 m.

Schrijft <uit>/<buurtcode>.json, met alle stations die adressen of laadpalen in de buurt voeden:
  {"v":1, "o":[lon, lat], "t":{"<station>":[x, y, tak, tak, ...]}}
o is een punt in de buurt (graden x 1e6); x en y van het station zijn stappen van 2e-6 graad vanaf o. Een tak is [begin, dx, dy, dx, dy, ...]:
begin is het nummer van het punt waar de tak begint (0 = het station), elk volgend punt is een stap vanaf het vorige en krijgt het
volgende nummer. Een station zonder kabels heeft alleen x en y.
"""
import argparse, collections, glob, gzip, json, os, pickle, re, sys
import numpy as np, shapely
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree
from shapely.ops import substring
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import koppel_trafos as kt

TOL_VORM = .7                       # m: zoveel mag de getekende lijn van de kabel afwijken
R_PAND, LAM, LIMIET = 30, 30, 6000  # m tot een kabel, kosten per m tot de kabel, grootste routekosten
STAP = 5e5                          # stappen per graad
pand = lambda s: (re.search(r'\d{16}', str(s)) or [str(s)])[0]


def lees(map_k, map_p, gm):
    """per pand het station en een adrespunt (RD), per buurt de stations die er adressen of laadpalen voeden"""
    P, buurten, st, palen = {}, {}, {}, []
    for f in kt.pakketten(map_p, gm):
        code = os.path.basename(f).split('.')[0]; k = os.path.join(map_k, code + '.json')
        if not os.path.exists(k): continue
        K = json.load(open(k)); inv = json.load(gzip.open(f))['in']; nr = [t[0] for t in K['t']]
        for t in K['t']: st[t[0]] = (t[1] / 1e5, t[2] / 1e5)
        A = collections.defaultdict(list)
        for v in inv['vbos']:
            if v.get('geometry'):
                for p in v['properties'].get('pand') or []: A[pand(p)].append(v['geometry']['coordinates'][:2])
        vlak = shapely.from_geojson(json.dumps(inv['buurt']['geometry'])); shapely.prepare(vlak); ids = [p for p in A if p in K['p']]
        xy = np.array([np.mean(A[p], 0) for p in ids]).reshape(-1, 2); t = [K['p'][p] for p in ids]; t = [nr[-1 - i if i < 0 else i] for i in t]
        mid = [min(A[p], key=lambda c, m=m: (c[0] - m[0]) ** 2 + (c[1] - m[1]) ** 2) for p, m in zip(ids, xy)]   # adres het dichtst bij het midden
        alle = [(q, i) for i, p in enumerate(ids) for q in A[p]]; bin_ = shapely.contains_xy(vlak, [q[0] for q, _ in alle], [q[1] for q, _ in alle]) if alle else []
        g = {t[i] for (_, i), b in zip(alle, bin_) if b} | {nr[i] for i, _, _ in K['l']}
        for p, i, m in zip(ids, t, mid): P[(p, i)] = m                       # een pand kan in twee pakketten staan
        palen += [(nr[i], x / 1e5, y / 1e5) for i, x, y in K['l']]; c = vlak.representative_point(); buurten[code] = (g, (c.x, c.y))
    S = [t for _, t in P] + [t for t, _, _ in palen]; X = list(P.values()) + [(x, y) for _, x, y in palen]
    return buurten, st, np.array(S), np.array(kt.naar_rd(*np.array(X).T)).T


class Routes:
    def __init__(s, D, ids, XS):
        """D = kabelkaart, ids en XS = stations met ligging (RD)"""
        kaart = np.array([[g['x'], g['y']] for _, g in D[642]]); d, i = cKDTree(kaart).query(XS); XS = np.where((d < 3)[:, None], kaart[i], XS)
        n = s.net = kt.Net(D, kaart, np.full(len(kaart), 400.), np.zeros((0, 2)), [])          # knopen: kabeleinden, aftakkingen, stations, kasten
        vrij = (n.I < n.n0) | (n.I >= n.n0 + n.ns); I, J, W = n.I[vrij], n.J[vrij], n.W[vrij]  # zonder de stations: een route gaat niet door een ander station
        o = np.lexsort((W, J, I)); I, J, W = I[o], J[o], W[o]; e = np.r_[True, (I[1:] != I[:-1]) | (J[1:] != J[:-1])]
        s.G = coo_matrix((W[e], (I[e], J[e])), shape=(n.N, n.N)).tocsr(); s.XS = dict(zip(ids, XS))
        ep = np.array([[l.coords[0], l.coords[-1]] for l in n.LS]).reshape(-1, 2); s.ep = cKDTree(ep); s.knoop = lambda x: np.where(x % 2 == 0, x // 2, n.nl + x // 2)
        s.sl = n.li * 1e6 + n.po; s.rij = np.empty(n.n0, int); s.rij[n.vlg] = np.arange(n.n0); s.kast = [(g['x'], g['y']) for _, g in D[643]]

    def kabels_bij(s, X):
        """kandidaten: elk punt met de kabels binnen R_PAND, en anders de dichtstbijzijnde"""
        n = s.net; pt = shapely.points(X); q, l = n.tr.query(pt, predicate='dwithin', distance=R_PAND)
        (ni, nl), nd = n.tr.query_nearest(pt, return_distance=True, all_matches=False); f = nd > R_PAND; q, l = np.r_[q, ni[f]], np.r_[l, nl[f]]
        off = shapely.distance(pt[q], n.LS[l]); pos = shapely.line_locate_point(n.LS[l], pt[q]); j = np.clip(np.searchsorted(s.sl, l * 1e6 + pos), 1, len(s.sl) - 1)
        re_ = np.where(n.li[j] == l, j, j - 1); li_ = np.where(n.li[j - 1] == l, j - 1, j)
        o = np.argsort(q, kind='stable'); return q[o], l[o], off[o], pos[o], li_[o], re_[o]

    def boom(s, t, q, l, off, pos, li_, re_):
        """boom van station t naar de punten: [(ouder, lijn)] in volgorde (ouder 0 = station, i = einde van tak i), en hoeveel punten geen route hebben"""
        n = s.net; x0 = s.XS[t]; v = np.array(s.ep.query_ball_point(x0, kt.R_STATION), int); alle = len(set(q.tolist()))
        if not len(v): return [], alle
        d, pre = dijkstra(s.G, directed=False, indices=np.unique(s.knoop(v)), return_predecessors=True, min_only=True, limit=LIMIET)[:2]
        a, b = n.vlg[li_], n.vlg[re_]; da = d[a] + np.abs(pos - n.po[li_]); db = d[b] + np.abs(n.po[re_] - pos); c = np.minimum(da, db) + LAM * off
        o = np.lexsort((c, q)); o = o[np.r_[True, q[o][1:] != q[o][:-1]]]; o = o[np.isfinite(c[o])]      # beste kabel per punt
        kin, eind = collections.defaultdict(list), {}                                  # kin: knoop -> [(volgende knoop, punten ernaartoe)], -1 = het station
        for k in o:                                                                    # laatste stuk kabel: van knoop u richting buurknoop w, tot het verste punt
            u, r, w = (a[k], li_[k], b[k]) if da[k] <= db[k] else (b[k], re_[k], a[k]); m = eind.get((int(u), int(w)))
            if m is None or abs(pos[k] - n.po[r]) > abs(m[1] - n.po[r]): eind[int(u), int(w)] = (int(r), float(pos[k]))
        klaar = set()
        for u, _ in eind:
            while u not in klaar:
                klaar.add(u); p = int(pre[u]); kin[max(p, -1)].append((u, s.stuk(p, u)))
                if p < 0: break
                u = p
        for (u, w), (r, p) in eind.items():
            if not (w in klaar and pre[w] == u) and abs(p - n.po[r]) >= 1: kin[u].append(((u, w), s.deel(n.li[r], n.po[r], p)))
        uit = []; st = [(-1, 0, [tuple(x0)])]
        while st:
            u, ouder, lijn = st.pop()
            while len(kin.get(u, ())) == 1: u, L = kin[u][0]; lijn = lijn + L
            if len(lijn) > 1: uit.append((ouder, lijn)); ouder = len(uit)
            for w, L in kin.get(u, ()): st.append((w, ouder, lijn[-1:] + L))
        return uit, alle - len(o)

    def stuk(s, u, w):
        """punten van knoop u naar buurknoop w: langs de kabel, of recht als het een aftakking, kast of station is"""
        n = s.net
        if 0 <= u < n.n0 and w < n.n0:
            i, j = s.rij[u], s.rij[w]
            if n.li[i] == n.li[j] and abs(i - j) == 1: return s.deel(n.li[i], n.po[i], n.po[j])
        return [s.kast[w - n.n0 - n.ns] if w >= n.n0 else tuple(n.LS[n.li[s.rij[w]]].interpolate(n.po[s.rij[w]]).coords[0])]

    def deel(s, l, p0, p1):
        """punten langs kabel l van positie p0 naar p1, zonder het eerste"""
        g = list(substring(s.net.LS[l], p0, p1).coords); return g[1:] or g


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--koppeling', required=True); ap.add_argument('--pakketten', required=True); ap.add_argument('--gemeente', required=True)
    ap.add_argument('--cache', default='liander.pkl'); ap.add_argument('--uit', default='../buurtlab-data/kabels'); A = ap.parse_args()
    buurten, st, S, X = lees(A.koppeling, A.pakketten, A.gemeente)
    if A.gemeente != 'GM0363': kt.GEBIED = kt.gemeentegebied(A.pakketten, A.gemeente)
    D = pickle.load(open(A.cache, 'rb')) if os.path.exists(A.cache) else {}; mist = [l for l in (642, 643, 112) if l not in D]
    if mist: D.update(kt.ophalen(mist)); pickle.dump(D, open(A.cache, 'wb'))
    nodig = sorted(set().union(*[g for g, _ in buurten.values()])); R = Routes(D, nodig, np.array(kt.naar_rd(*np.array([st[t] for t in nodig]).T)).T)
    houd = np.isin(S, nodig); S, X = S[houd], X[houd]; K = R.kabels_bij(X); sk = S[K[0]]; o = np.argsort(sk, kind='stable'); grens = np.searchsorted(sk[o], nodig + ['~'])
    bomen, som = {}, collections.Counter()
    for t, a, b in zip(nodig, grens[:-1], grens[1:]):
        i = o[a:b]; takken, zonder = R.boom(t, *[k[i] for k in K]) if b > a else ([], 0); som['stations'] += 1; som['punten'] += len(set(K[0][i].tolist())); som['zonder route'] += zonder; som['station zonder kabel'] += not takken
        lijnen = shapely.simplify([shapely.LineString(l) for _, l in takken], TOL_VORM) if takken else []
        bomen[t] = (R.XS[t], [(p, shapely.get_coordinates(l)) for (p, _), l in zip(takken, lijnen)]); som['km kabel'] += sum(l.length for l in lijnen) / 1000
    os.makedirs(A.uit, exist_ok=True)
    for code, (g, (lon, lat)) in buurten.items():
        uit = {}; o0 = [round(lon * 1e6), round(lat * 1e6)]; hoek = lambda P: np.round((np.array(kt.naar_ll(*np.atleast_2d(P).T)).T - np.array(o0) / 1e6) * STAP).astype(int)
        for t in sorted(g):
            x0, takken = bomen[t]; p0 = hoek(x0)[0]; r = [int(p0[0]), int(p0[1])]; nr, plek = [0], [p0]; n = 0   # nr[i] = nummer van het laatste punt van tak i
            for ouder, L in takken:
                H = hoek(L[1:]); v = plek[ouder]; tak = [nr[ouder]]
                for h in H:
                    if (h == v).all(): continue
                    tak += [int(h[0] - v[0]), int(h[1] - v[1])]; v = h; n += 1
                if len(tak) == 1: nr.append(nr[ouder]); plek.append(plek[ouder]); continue
                r.append(tak); nr.append(n); plek.append(v)
            uit[t] = r; som['bomen'] += 1; som['hoekpunten'] += n
        s = json.dumps(dict(v=1, o=o0, t=uit), separators=(',', ':')); open(os.path.join(A.uit, code + '.json'), 'w').write(s); som['buurten'] += 1; som['bytes'] += len(s)
    print(A.gemeente, {k: round(v, 1) for k, v in som.items()}, flush=True)


if __name__ == '__main__': main()
