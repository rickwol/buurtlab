#!/usr/bin/env python3
"""Stroomverbruik per pand uit het aansluitingenregister van Liander.

  python3 tools/registerverbruik.py --kv verbruiksdata-kv-2026.csv --laadpaal laadpaal.csv \\
      --pakketten ../buurtlab-data/pakketten [--gemeente GM0268] [--cache pc6.pkl]

Schrijft ../buurtlab-data/verbruik/<buurtcode>.json. Bronnen: Liander, Verbruiksdata kleine aansluitingen (per postcode-6,
standaardjaarverbruik op 1 januari); CBS, gemiddeld verbruik per woning per postcode-6 (2023, via PDOK); BAG.
Een kleine aansluiting is hooguit 3 x 80 A. Liander voegt postcodes met minder dan 10 aansluitingen samen.

Per postcode (of groep postcodes):
1. Openbare laadpalen eraf: PAAL kWh per stuk. Die staan apart in ../buurtlab-data/koppeling.
2. Wat na de woningen (CBS) overblijft, is voor bedrijven. Past het geschatte verbruik van de bedrijfsadressen (KENTAL)
   daar niet in, dan krijgt het grootste adres een grootverbruikaansluiting, tot de rest past. Grootverbruik staat niet
   in het register en blijft dus een schatting met kentallen.
3. De rest gaat naar de woningen, naar rato van hun geschatte verbruik. Daar zit ook het gezamenlijke verbruik van
   woongebouwen in (lift, verlichting, pompen).
Het verbruik per pand is dus een verdeling van een postcodetotaal, geen meting van dat pand.

Uitvoer: w = kWh per woning per pand (gemiddeld); u = per pand en functie [klein kWh, groot kWh, m2 groot];
functies: w winkel, k kantoor, z zorg, o onderwijs, l logies, c cel, i industrie, s sport, b bijeenkomst, v overig.
"""
import argparse, bisect, collections, glob, gzip, json, os, pickle, re, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np, pandas as pd, shapely

PC6 = 'https://api.pdok.nl/cbs/postcode6/ogc/v1/collections/postcode6/items?f=json&limit=1000&jaarcode=2023&bbox='
WEG = re.compile('ingetrokken|niet gereal|ten onrechte|gesloopt', re.I)
CODE = dict(winkelfunctie='w', kantoorfunctie='k', gezondheidszorgfunctie='z', onderwijsfunctie='o', logiesfunctie='l', celfunctie='c',
            industriefunctie='i', sportfunctie='s', bijeenkomstfunctie='b')          # al het andere behalve wonen: v
# kWh per m2 om adressen te verdelen en grootverbruik te schatten; zelfde waarden als in app.js. s en b naar grootte, zie bijeen()
KENTAL = dict(w=130, k=65, z=65, o=45, l=110, c=110, i=50, v=20)
PAAL = 15950            # kWh per laadpaal per jaar: meerverbruik in postcodes zonder bedrijven (15.250-16.600)
MIN_GROOT = 25e3        # kWh: kleinere adressen krijgen nooit een grootverbruikaansluiting
M2 = np.array([[25, 1150], [50, 1280], [75, 1780], [100, 2130], [150, 2920], [250, 3970]]).T   # als KWH_M2 in app.js


def bijeen(m2): return np.interp(np.log(np.clip(m2, 75, 1000)), np.log([75, 300, 1000]), [200, 110, 50])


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


def postcodes(cache, V):
    if cache and os.path.exists(cache): return pickle.load(open(cache, 'rb'))
    tegels = sorted({(i, j) for i, j in zip(np.floor(V.x / .02).astype(int), np.floor(V.y / .01).astype(int))}); tegels = [(i * .02, j * .01, (i + 1) * .02, (j + 1) * .01) for i, j in tegels]   # alleen waar adressen staan
    with ThreadPoolExecutor(6) as ex:
        F = {f['properties']['postcode6']: (f['properties']['gemiddeld_elektriciteitsverbruik_woning'], json.dumps(f['geometry']))
             for r in ex.map(lambda b: alles(PC6 + ','.join(f'{v:.4f}' for v in b)), tegels) for f in r}
    if cache: pickle.dump(F, open(cache, 'wb'))
    return F


def adressen(map_, gm=''):
    """verblijfsobjecten binnen hun buurt, met pand en gebruiksdoel zoals de app ze telt"""
    R = []
    for f in sorted(glob.glob(os.path.join(map_, f'BU{gm[2:]}*.json.gz'))):
        I = json.load(gzip.open(f))['in']; vlak = shapely.from_geojson(json.dumps(I['buurt']['geometry'])); shapely.prepare(vlak)
        for v in I['vbos']:
            q = v['properties']
            if not q.get('pand') or not v.get('geometry') or WEG.search(q.get('status') or ''): continue
            x, y = v['geometry']['coordinates'][:2]
            if not shapely.contains_xy(vlak, x, y): continue
            doel = re.split('[,;]', q.get('gebruiksdoel') or '')[0].strip()
            R.append((os.path.basename(f)[:10], (re.search(r'\d{16}', str(q['pand'][0])) or [str(q['pand'][0])])[0], '' if doel == 'woonfunctie' else CODE.get(doel, 'v'), float(q.get('oppervlakte') or 0), x, y))
    return pd.DataFrame(R, columns=['buurt', 'pand', 'f', 'm2', 'x', 'y'])


def register(pad):
    """kleinverbruik elektriciteit; elke regel in het bestand is een tekst met tabs"""
    r = [x.strip().strip('"').split('\t') for x in open(pad, encoding='utf-8-sig')]; K = pd.DataFrame(r[1:], columns=r[0]); K = K[K.PRODUCTSOORT == 'ELK']
    return K.assign(kwh=K.TOT_E.astype(float), n=K.AANSLUITINGEN_AANTAL.astype(int)).sort_values('POSTCODE').set_index('POSTCODE')[['POSTCODE_EIND', 'kwh', 'n']]


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--kv', required=True); ap.add_argument('--laadpaal', required=True); ap.add_argument('--pakketten', required=True)
    ap.add_argument('--gemeente', default='GM0363'); ap.add_argument('--cache'); ap.add_argument('--uit', default='../buurtlab-data/verbruik'); A = ap.parse_args()
    K = register(A.kv); begin, eind = K.index.tolist(), K.POSTCODE_EIND.tolist()

    def groep(p):
        i = bisect.bisect_right(begin, p) - 1 if isinstance(p, str) else -1
        return begin[i] if i >= 0 and p <= eind[i] else None
    V = adressen(A.pakketten, A.gemeente); F = postcodes(A.cache, V); pc = list(F); print(len(V), 'adressen,', len(pc), 'postcodes', flush=True)
    i, j = shapely.STRtree(shapely.from_geojson([F[p][1] for p in pc])).query(shapely.points(V.x, V.y), predicate='intersects')
    V['pc'] = None; V.loc[V.index[i], 'pc'] = np.array(pc)[j]; V['g'] = V.pc.map(groep); won = (V.f == '').values
    L = pd.read_csv(A.laadpaal, sep=';', dtype=str, encoding='utf-8-sig').drop_duplicates('MARKETEVALUATIONPOINT_EAN')
    palen = L.STREETADDRESS_POSTALCODE.str.replace(' ', '').map(groep).value_counts()
    # geschat verbruik per adres
    cbs = V.pc.map(lambda p: F[p][0] if p in F and (F[p][0] or -1) > 0 else np.nan).astype(float).values
    e = np.where(won, np.interp(V.m2.clip(25, 250), *M2), np.where(V.f.isin(['s', 'b']), bijeen(V.m2.values), V.f.map(KENTAL).fillna(0)) * V.m2)
    e = np.where(~won & (V.m2 <= 15), 300, e); gem = pd.Series(e[won]).groupby(V.pc.values[won]).mean()
    e[won] *= pd.Series(cbs[won] / V.pc.map(gem).values[won]).clip(.4, 2.5).fillna(1).values
    V['e'] = e; V['cbs'] = np.where(won, np.where(np.isnan(cbs), e, cbs), 0)
    klein, groot = np.zeros(len(V)), np.zeros(len(V))
    for g, ix in V.groupby('g').indices.items():
        tot = max(K.kwh[g] - PAAL * palen.get(g, 0), .15 * K.kwh[g]); w, b = ix[won[ix]], ix[~won[ix]]; over = tot
        if len(b):
            ruimte = max(tot - 1.02 * V.cbs.values[w].sum(), .03 * tot); b = b[np.argsort(-e[b])]; s = e[b].sum(); k = 0
            while k < len(b) and s > 1.3 * ruimte + 5000 and e[b[k]] > MIN_GROOT: s -= e[b[k]]; k += 1
            groot[b[:k]] = e[b[:k]]; rest = b[k:]; s = e[rest].sum()
            if s > 0: klein[rest] = e[rest] * min(ruimte / s, 3 if len(w) else 1e9); over -= klein[rest].sum()
        if len(w): klein[w] = e[w] / e[w].sum() * max(over, .3 * tot)
    # buiten het register: woningen schatten, grote bedrijfsadressen op een grote aansluiting
    z = V.g.isna().values; klein[z & won] = e[z & won]; m = z & ~won; groot[m & (e > MIN_GROOT)] = e[m & (e > MIN_GROOT)]; klein[m & (e <= MIN_GROOT)] = e[m & (e <= MIN_GROOT)]
    V['klein'], V['groot'] = klein, groot; V['m2g'] = np.where(groot > 0, V.m2, 0)
    os.makedirs(A.uit, exist_ok=True); som = collections.Counter()
    for b, D in V.groupby('buurt'):
        W = D[D.f == ''].groupby('pand').klein.mean().clip(100, 20000); u = collections.defaultdict(dict)
        for (p, f), r in D[D.f != ''].groupby(['pand', 'f'])[['klein', 'groot', 'm2g']].sum().iterrows():
            if r.klein + r.groot >= 100: u[p][f] = [round(r.klein), round(r.groot), round(r.m2g)]
        json.dump(dict(v=1, bron='Liander 2026', w={p: round(x / 10) * 10 for p, x in W.items()}, u=u), open(os.path.join(A.uit, b + '.json'), 'w'), separators=(',', ':')); som['buurten'] += 1
    for l, q in (('woningen', won), ('bedrijven', ~won)): print(f'{l}: klein {klein[q].sum() / 1e6:.0f} GWh, groot {groot[q].sum() / 1e6:.0f} GWh op {(groot[q] > 0).sum()} adressen')
    G = V.g.dropna().unique(); print(som['buurten'], f'buurten; register voor deze postcodes {K.kwh[G].sum() / 1e6:.0f} GWh, waarvan {int(palen.reindex(G).sum())} laadpalen x {PAAL} kWh')


if __name__ == '__main__': main()
