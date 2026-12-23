#!/usr/bin/env python3
"""Stroomverbruik per woning naar oppervlakte, type en bouwjaar, afgeleid uit CBS postcode-6 en de BAG.

  python3 tools/woningverbruik.py --pakketten ../buurtlab-data/pakketten

Het CBS geeft per postcode-6 het gemiddelde verbruik (2023, via PDOK). De BAG-woningen in die postcode geven
oppervlakte, type en bouwjaar. De uitkomst staat in app.js als KWH_M2, KWH_TYPE en KWH_BJ. Buurten met 10%
of meer volledig elektrisch verwarmde woningen tellen niet mee, zodat warmtepompen de cijfers niet verhogen.
"""
import argparse, collections, glob, gzip, json, os, re, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np, pandas as pd, shapely
from scipy.optimize import least_squares

PC6 = 'https://api.pdok.nl/cbs/postcode6/ogc/v1/collections/postcode6/items?f=json&limit=1000&jaarcode=2023&bbox='
BUURT = 'https://api.pdok.nl/cbs/wijken-en-buurten-2024/ogc/v1/collections/buurten/items?f=json&limit=1000&gemeentecode=GM0363'
WEG = re.compile('ingetrokken|niet gereal|ten onrechte|gesloopt', re.I)
JAAR = np.array([1946, 1965, 1975, 1992, 2006, 2015]); M2 = np.array([25, 50, 75, 100, 150, 250.])


def alles(u):
    R = []
    while u:
        for t in range(6):
            try: d = json.load(urllib.request.urlopen(u, timeout=60)); break
            except Exception:
                if t == 5: raise
                time.sleep(2 * (t + 1))
        if not d['features']: break
        R += d['features']; u = next((l['href'] for l in d['links'] if l['rel'] == 'next'), None)
    return R


def woningen(map_):
    R, vorm, bj = [], {}, {}
    for f in sorted(glob.glob(os.path.join(map_, '*.json.gz'))):
        I = json.load(gzip.open(f))['in']; poly = shapely.from_geojson(json.dumps(I['buurt']['geometry'])); shapely.prepare(poly)
        for p in I['pands']:
            k = str(p['properties']['identificatie'])[-16:]; vorm[k] = p['geometry']; bj[k] = int(p['properties'].get('bouwjaar') or 0)
        for v in I['vbos']:
            q = v['properties']
            if not str(q.get('gebruiksdoel')).startswith('woonfunctie') or not q.get('pand') or not v.get('geometry') or WEG.search(q.get('status') or ''): continue
            x, y = v['geometry']['coordinates'][:2]
            if shapely.contains_xy(poly, x, y): R.append((os.path.basename(f)[:10], str(q['pand'][0])[-16:], float(q.get('oppervlakte') or 0), x, y))
    V = pd.DataFrame(R, columns=['buurt', 'pand', 'm2', 'x', 'y']); V['n'] = V.groupby('pand').pand.transform('size'); V['bj'] = V.pand.map(bj)
    # type zoals in de app: flat vanaf 4 woningen per pand; vrijstaand raakt geen ander woonpand
    k = [p for p, n in V.groupby('pand').size().items() if n < 4 and vorm.get(p)]; g = shapely.from_geojson([json.dumps(vorm[p]) for p in k])
    a, b = shapely.STRtree(g).query(g, predicate='dwithin', distance=5e-7); buur = np.zeros(len(k), bool); buur[a[a != b]] = True
    los = {p for p, z in zip(k, buur) if not z}
    V['type'] = np.where(V.n >= 4, 0, np.where(V.pand.isin(los) & (V.n <= 2), 2, 1)); return V


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--pakketten', required=True); A = ap.parse_args(); V = woningen(A.pakketten)
    tegels = [(x, y, x + .02, y + .01) for x in np.arange(4.72, 5.12, .02) for y in np.arange(52.27, 52.44, .01)]
    with ThreadPoolExecutor(6) as ex: F = {f['properties']['postcode6']: f for r in ex.map(lambda b: alles(PC6 + ','.join(f'{v:.4f}' for v in b)), tegels) for f in r}
    pc = list(F); i, j = shapely.STRtree(shapely.from_geojson([json.dumps(F[p]['geometry']) for p in pc])).query(shapely.points(V.x, V.y), predicate='intersects')
    V['pc'] = None; V.loc[V.index[i], 'pc'] = np.array(pc)[j]
    pos = lambda v: max(0, v) if v is not None and v > -90000 else 0
    el = {f['properties']['buurtcode']: pos(f['properties'].get('percentage_aardgasvrije_woningen')) - pos(f['properties'].get('percentage_woningen_met_stadsverwarming')) for f in alles(BUURT)}
    V['el'] = V.buurt.map(el).fillna(0); g = V.groupby('pc'); Q = pd.DataFrame(dict(n=g.size(), el=g.el.mean(), wijk=g.buurt.first().str[:8]))
    Q['kwh'] = [F[p]['properties']['gemiddeld_elektriciteitsverbruik_woning'] for p in Q.index]; Q['cbs'] = [F[p]['properties']['aantal_woningen'] for p in Q.index]
    Q = Q[(Q.kwh > 0) & (Q.n >= 5) & (Q.n / Q.cbs).between(.8, 1.25) & (Q.el < 10)]; V = V[V.pc.isin(Q.index) & V.m2.between(10, 1000)]
    ix = pd.Series(np.arange(len(Q)), Q.index)[V.pc].values; y = Q.kwh.values.astype(float); w = np.bincount(ix, minlength=len(Q)).astype(float); print(len(Q), 'postcodes,', len(V), 'woningen')
    b = np.searchsorted(JAAR, V.bj, side='right'); t = V.type.values; m = V.m2.clip(M2[0], M2[-1]).values; j = np.clip(np.searchsorted(M2, m, side='right') - 1, 0, len(M2) - 2); f = (m - M2[j]) / (M2[j + 1] - M2[j])
    gem = lambda v: np.bincount(ix, v, minlength=len(Q)) / w
    model = lambda p: gem((p[j] * (1 - f) + p[j + 1] * f) * np.r_[1, p[6:8]][t] * np.r_[p[8:11], 1, p[11:14]][b])
    p0 = np.r_[1200, 1600, 1900, 2300, 2900, 3700, np.ones(8)]
    fit = lambda z: least_squares(lambda p: ((model(p) - y) / 300 * np.sqrt(w / w.mean()))[z], p0, loss='soft_l1', x_scale=p0 * .1, max_nfev=40).x
    W = np.random.default_rng(1).permutation(sorted(set(Q.wijk))); vak = Q.wijk.map({a: i % 5 for i, a in enumerate(W)}).values; uit = np.zeros(len(y))
    for v in range(5): uit[vak == v] = model(fit(vak != v))[vak == v]
    r2 = lambda o: 1 - np.average((o - y) ** 2, weights=w) / np.average((y - np.average(y, weights=w)) ** 2, weights=w)
    print(f'op andere wijken: gemiddelde fout {np.average(np.abs(uit - y), weights=w):.0f} kWh, R2 {r2(uit):.2f}'); p = fit(np.ones(len(y), bool))
    print('m2', dict(zip(M2.astype(int).tolist(), p[:6].round().tolist()))); print('rij', p[6].round(2), 'vrij', p[7].round(2)); print('bouwjaar', dict(zip(['<1946', '46-65', '65-75', '75-92', '92-06', '06-15', '15+'], np.r_[p[8:11], 1, p[11:14]].round(2).tolist())))


if __name__ == '__main__': main()
