#!/usr/bin/env python3
"""Warmtevraag per energielabel, afgeleid uit het werkelijke gasverbruik per postcode-6 (CBS 2023), EP-Online en de BAG.

  python3 tools/gaslabel.py --pakketten ../buurtlab-data/pakketten ../buurtlab-data-2/pakketten --gemeenten 0034 0080 0200 --cache /tmp/gaslabel

Het CBS geeft per postcode-6 het gemiddelde gasverbruik per woning. Daar gaat het gas voor koken (37 m³) en tapwater af. De rest is
ruimteverwarming: per postcode de som van oppervlakte x warmtevraag per m² van elk label. De buurtpakketten geven oppervlakte, bouwjaar en het
meest voorkomende geregistreerde label per pand; pakketten zonder labels doen niet mee. De uitkomst staat in app.js als SPEC en labelFromYear.
"""
import argparse, glob, gzip, json, os, re, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np, pandas as pd, shapely

PC6 = 'https://api.pdok.nl/cbs/postcode6/ogc/v1/collections/postcode6/items?f=json&limit=1000&jaarcode=2023&bbox='
WEG = re.compile('ingetrokken|niet gereal|ten onrechte|gesloopt', re.I)
KOKEN, KWH, TAP = 37, 8.8 * .95, {False: 1800, True: 1500}  # m³ per jaar, nuttige kWh per m³, tapwater per grondgebonden woning en per flat
KLAS = ['N', 'A', 'B', 'C', 'D', 'EFG']  # N: label A of hoger en gebouwd vanaf 2006
PERIODE = [('t/m 1945', 0, 1945), ('1946-1974', 1946, 1974), ('1975-1991', 1975, 1991), ('1992-2005', 1992, 2005), ('2006-2014', 2006, 2014), ('vanaf 2015', 2015, 9999)]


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


def pid(x):
    m = re.search(r'\d{16}', str(x)); return m[0] if m else str(x)


def woningen(mappen, gm, cache):
    """Eén regel per woning: oppervlakte, bouwjaar, label van het pand, postcode en het gemiddelde gasverbruik in die postcode."""
    uit = cache and os.path.join(cache, f'pc6_{gm}.pkl')
    if uit and os.path.exists(uit): return pd.read_pickle(uit)
    R = []
    for f in sorted(f for m in mappen for f in glob.glob(os.path.join(m, f'BU{gm}*.json.gz'))):
        I = json.load(gzip.open(f))['in']; vlak = shapely.from_geojson(json.dumps(I['buurt']['geometry'])); shapely.prepare(vlak); L = I.get('labels') or {}
        bj = {pid(p['properties']['identificatie']): int(p['properties'].get('bouwjaar') or 0) for p in I['pands']}
        for v in I['vbos']:
            q = v['properties']
            if not q.get('pand') or not v.get('geometry') or WEG.search(q.get('status') or '') or re.split('[,;]', q.get('gebruiksdoel') or '')[0].strip() != 'woonfunctie': continue
            x, y = v['geometry']['coordinates'][:2]
            if shapely.contains_xy(vlak, x, y): p = pid(q['pand'][0]); R.append((p, float(q.get('oppervlakte') or 0), bj.get(p, 0), L[p]['l'] if p in L else None, x, y))
    V = pd.DataFrame(R, columns=['pand', 'm2', 'bj', 'lab', 'x', 'y']); V['np'] = V.groupby('pand').pand.transform('size')
    T = sorted(set(zip(np.floor(V.x / .02).astype(int), np.floor(V.y / .01).astype(int))))
    with ThreadPoolExecutor(5) as ex: F = {f['properties']['postcode6']: f for r in ex.map(lambda t: alles(PC6 + ','.join(f'{v:.4f}' for v in (t[0] * .02, t[1] * .01, (t[0] + 1) * .02, (t[1] + 1) * .01))), T) for f in r}
    pc = list(F); i, j = shapely.STRtree(shapely.from_geojson([json.dumps(F[p]['geometry']) for p in pc])).query(shapely.points(V.x, V.y), predicate='intersects')
    V['pc'] = None; V.loc[V.index[i], 'pc'] = np.array(pc)[j]; V = V[V.pc.notna()]; V['gas'] = V.pc.map(lambda p: F[p]['properties']['gemiddeld_gasverbruik_woning'])
    if uit: os.makedirs(cache, exist_ok=True); V.to_pickle(uit)
    return V


def per_postcode(V, groep, namen):
    """Per postcode de gemiddelde m² per woning in elke groep, het gas en het vaste deel (koken en tapwater)."""
    g = V.groupby('pc'); A = pd.DataFrame({'n': g.size(), 'gas': g.gas.first(), 'flat': g.flat.mean(), 'met': g.lab.apply(lambda s: s.notna().mean())})
    for k in namen: A[k] = (V.m2 * (groep == k)).groupby(V.pc).sum() / A.n
    A = A[(A.n >= 8) & A.gas.between(300, 6000) & A.flat.isin([0, 1])].copy(); A['vast'] = KOKEN + np.where(A.flat == 1, TAP[True], TAP[False]) / KWH; A['pc4'] = A.index.str[:4]; return A


def schat(S, namen, gelijk=True, rond=8):
    """Kleinste kwadraten in kWh per m²; uitschieters vallen af. gelijk: flats en grondgebonden woningen tellen samen even zwaar."""
    t = S.groupby('flat').n.sum(); w = np.sqrt(S.n.values * (S.flat.map(S.n.sum() / len(t) / t).values if gelijk else 1)); X = S[namen].values; y = (S.gas - S.vast).values; k = np.ones(len(S), bool); mee = X.sum(0) > 0; b = np.full(len(namen), np.nan)
    for _ in range(rond):
        b[mee] = np.linalg.lstsq(X[k][:, mee] * w[k, None], y[k] * w[k], rcond=None)[0]; r = y - X[:, mee] @ b[mee]; k = np.abs(r) < 3 * 1.48 * np.median(np.abs(r[k]))
    return b * KWH


def fout(S, m):
    """Gemiddelde afwijking in m³ per woning, met één factor per postcode-4 (zoals de app per buurt schaalt op het gasverbruik)."""
    q = pd.DataFrame({'g': S.pc4, 'a': (S.gas - S.vast) * S.n, 'b': m * S.n}).groupby('g')[['a', 'b']].sum(); e = m * (q.a / q.b).reindex(S.pc4).values + S.vast.values - S.gas.values; return np.average(np.abs(e), weights=S.n)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--pakketten', nargs='+', required=True); ap.add_argument('--gemeenten', nargs='+', required=True); ap.add_argument('--cache'); A = ap.parse_args()
    V = pd.concat([woningen(A.pakketten, g, A.cache) for g in A.gemeenten], ignore_index=True); V = V[(V.gas > 0) & V.m2.between(20, 400) & (V.bj > 1000)].reset_index(drop=True); V['flat'] = V.np >= 4
    goed = V.lab.isin(['A+', 'A']); klas = V.lab.where(~goed, np.where(V.bj >= 2006, 'N', 'A'))
    S = per_postcode(V, klas, KLAS); S = S[S.met >= .85]; b = schat(S, KLAS)
    rng = np.random.default_rng(3); G = {p: d for p, d in S.groupby('pc4')}; P = list(G)
    lo, hi = np.percentile([schat(pd.concat([G[p] for p in rng.choice(P, len(P))]), KLAS, rond=4) for _ in range(300)], [2.5, 97.5], axis=0)
    print(f'{len(S)} postcodes met een label voor 85% van de woningen, {int(S.n.sum())} woningen; kWh warmte per m² per jaar')
    for i, k in enumerate(KLAS): print(f'  {k:4s} {b[i]:5.1f}  (95%: {lo[i]:.0f}-{hi[i]:.0f})  huizen {schat(S[S.flat == 0], KLAS)[i]:5.1f}  flats {schat(S[S.flat == 1], KLAS)[i]:5.1f}')
    print(f'gemiddelde afwijking {fout(S, S[KLAS].values @ b):.0f} m³ per woning; zonder verschil tussen labels {fout(S, S[KLAS].values.sum(1)):.0f} m³')
    # woningen zonder geregistreerd label naast woningen met een label uit dezelfde bouwperiode
    per = pd.Series('', V.index); namen = []
    for n, a, z in PERIODE:
        for t, m in ((' met', V.lab.notna()), (' zonder', V.lab.isna())): per[V.bj.between(a, z) & m] = n + t; namen.append(n + t)
    T = per_postcode(V, per, namen); H = T[T.flat == 0]; c = schat(H, namen); print(f'grondgebonden woningen, {int(H.n.sum())} in {len(H)} postcodes: met en zonder geregistreerd label')
    for i, (n, *_) in enumerate(PERIODE): print(f'  {n:10s} {c[2 * i]:5.1f} {c[2 * i + 1]:5.1f}')


if __name__ == '__main__': main()
