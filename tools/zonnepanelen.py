#!/usr/bin/env python3
"""Zonnepanelen die er nu liggen, per pand, uit de teruglevering per postcode van Liander.

  python3 tools/zonnepanelen.py --tl terugleverdata-kv-2026.csv --pakketten ../buurtlab-data/pakketten \\
      [--gemeente GM0268] [--cache pc6.pkl] [--zon ../buurtlab-data/zon] [--uit ../buurtlab-data/verbruik] [--foto zonnepanelen-liander.parquet]

Vult ../buurtlab-data/verbruik/<buurtcode>.json aan. Draai het dus na registerverbruik.py, met dezelfde cache.
Bronnen: Liander, Terugleverdata kleine aansluitingen (per postcode-6, verwachte teruglevering per jaar op 1 januari); BAG; geschikt
dakoppervlak uit 3DBAG (in de buurtpakketten); RVO, Kansrijke daken voor zonnestroom (aantal belemmeringen per pand).
Een kleine aansluiting is hooguit 3 x 80 A. Liander voegt postcodes met minder dan 10 aansluitingen samen.

Per postcode (of groep postcodes):
1. Eigen gebruik: wat mensen direct zelf gebruiken, meet Liander niet. Aanname: een derde van de opbrengst, dus de helft van de teruglevering,
   en hooguit 60% van het verbruik van het net.
2. Vermogen: (teruglevering + eigen gebruik) / 900 kWh per kWp. Is minder dan de helft van de aansluitingen teruggevonden (nieuwbouw), dan telt
   de teruglevering naar verhouding mee.
3. Welk dak panelen heeft, is niet bekend. Bedrijven met alleen een grote aansluiting vallen af, want die staan niet in het bestand. Het
   vermogen gaat naar rato van BENUT over de daken: het deel van het geschikte dak dat in het hele gebied gemiddeld benut is (kleinste
   kwadraten, per postcode). Op een kleine aansluiting past hooguit 80 kWp. Binnen huizen, flats en bedrijven komt het daarna als hele
   installaties op een deel van de daken, langs de straat, zodat elk stuk straat op zijn eigen deel uitkomt.
4. Het eigen gebruik telt op bij het verbruik van alle woningen of kleine bedrijven in de postcode, naar rato van hun verbruik.
Adressen zonder postcode in het bestand (ongeveer 1%) krijgen het gemiddelde voor hun soort dak.

Grote daken (alleen met --foto): een veld vanaf 80 kWp hangt meestal achter een grote aansluiting en staat dan niet in het bestand van Liander.
Voor panden zonder woning komt het vermogen van zo'n veld uit de telling op luchtfoto's (een parquet met pand_id, buurt_code, panelen en kwp). Die
panden doen niet mee in stap 3. Panden met een woning, en velden onder 80 kWp, volgen altijd uit de teruglevering. Waarom 80: op alle postcodes samen
zit van velden tot 55 kWp 70 tot 100% in de teruglevering van kleine aansluitingen, van 55 tot 80 kWp de helft, en vanaf 80 kWp hooguit een vijfde.

Uitvoer: z = kWp per pand; e = eigen zonnestroom in kWh per woning per pand; vierde getal in u = eigen zonnestroom van kleine bedrijven in kWh;
f = kWp per pand op grote daken zonder woning, geteld op luchtfoto's (leeg als die er niet zijn, afwezig zonder --foto).
"""
import argparse, bisect, collections, glob, gzip, json, os, re, sys
import numpy as np, pandas as pd, shapely
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from registerverbruik import WEG, adressen, postcodes

OPBRENGST = 900                          # kWh per kWp per jaar, als in app.js
PER_KWH, HOOGUIT = .5, .6                # eigen gebruik: per kWh teruglevering, en hooguit dit deel van het verbruik van het net
KWP_M2, FLAT_VANAF = .2, 4               # kWp per m2 geschikt dak; woningen in een pand
HUIS, FLAT, BEDRIJF = 0, 1, 2
BENUT = np.array([[.31, .11], [.12, .06], [.09, .09]])   # benut deel van het geschikte dak: hooguit 1 belemmering, 2 of meer
TOT = np.array([8, 1.5, 55])             # kWp waarover BENUT geldt: per woning, per woning, per adres
GEWOON = np.array([4, 1, 30])            # kWp van een gewone installatie: per woning, per woning, per adres
MAX = 80                                 # kWp per adres: ongeveer wat een aansluiting van 3 x 80 A (55 kW) aankan


def teruglevering(pad):
    """kWh per jaar per groep postcodes; elke regel in het bestand is een tekst met tabs"""
    r = [x.strip().strip('"').split('\t') for x in open(pad, encoding='utf-8-sig')]; T = pd.DataFrame(r[1:], columns=r[0]); T = T[T.PRODUCTSOORT == 'ELK']
    return T.assign(kwh=T.TOT_E_INV.astype(float), n=T.AANSLUITINGEN_AANTAL.astype(int)).sort_values('POSTCODE').set_index('POSTCODE')[['POSTCODE_EIND', 'kwh', 'n']]


def vul(kwp, gewicht, dak):
    """kwp naar rato van gewicht, maar op geen dak meer dan erop past; past het samen niet, dan alles naar rato van het dak"""
    if kwp >= dak.sum(): return dak * kwp / dak.sum() if dak.sum() > 0 else np.full(len(dak), kwp / len(dak))
    x, vrij = np.zeros(len(dak)), (gewicht > 0) & (dak > 0)
    while vrij.any():
        y = gewicht * (kwp - x.sum()) / gewicht[vrij].sum(); vol = vrij & (y >= dak)
        if not vol.any(): x[vrij] = y[vrij]; return x
        x[vol] = dak[vol]; vrij &= ~vol
    ruim = dak - x; return x + ruim * (kwp - x.sum()) / ruim.sum()


def installaties(x, gewoon, dak):
    """x (kWp per dak, in de volgorde van de straat) als hele installaties op een deel van de daken; het totaal blijft gelijk"""
    maat = np.maximum(np.minimum(gewoon, dak), x); y, over = np.zeros(len(x)), 0.
    for i in range(len(x)):
        over += x[i]
        if x[i] > 0 and over >= maat[i] / 2: y[i] = maat[i]; over -= maat[i]
    if not y.any(): y[np.argmax(x)] = 1
    return y * x.sum() / y.sum()


def grote_daken(pad, V, buurten, weg):
    """kWp per pand voor velden vanaf MAX kWp op panden zonder woning: {buurt: {pand: kWp}}. Zonder adres telt de buurt uit het bestand.
    weg = panden die volgens de BAG gesloopt of nooit gebouwd zijn, en panden met een woning erin"""
    U = pd.read_parquet(pad, columns=['pand_id', 'buurt_code', 'panelen', 'kwp']); U = U[(U.panelen == 'ja') & (U.kwp >= MAX) & ~U.pand_id.isin(V.pand[V.f == '']) & ~U.pand_id.isin(weg)]
    thuis = V[V.pand.isin(U.pand_id)].groupby('pand').buurt.agg(lambda b: b.mode()[0]); uit = collections.defaultdict(dict)
    for p, b, k in zip(U.pand_id, U.pand_id.map(thuis).fillna(U.buurt_code), U.kwp):
        if b in buurten: uit[b][p] = round(k)
    return uit


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--tl', required=True); ap.add_argument('--pakketten', required=True); ap.add_argument('--gemeente', default='GM0363')
    ap.add_argument('--cache'); ap.add_argument('--zon', default='../buurtlab-data/zon'); ap.add_argument('--uit', default='../buurtlab-data/verbruik'); ap.add_argument('--foto'); A = ap.parse_args()
    T = teruglevering(A.tl); begin, eind = T.index.tolist(), T.POSTCODE_EIND.tolist()

    def groep(p):
        i = bisect.bisect_right(begin, p) - 1 if isinstance(p, str) else -1
        return begin[i] if i >= 0 and p <= eind[i] else None
    F = [f for f in sorted(glob.glob(os.path.join(A.pakketten, f'BU{A.gemeente[2:]}*.json.gz'))) if os.path.exists(os.path.join(A.uit, os.path.basename(f)[:10] + '.json'))]
    V = adressen(F); P = postcodes(A.cache, V); pc = list(P)
    i, j = shapely.STRtree(shapely.from_geojson([P[p][1] for p in pc])).query(shapely.points(V.x, V.y), predicate='intersects'); V['pc'] = None; V.loc[V.index[i], 'pc'] = np.array(pc)[j]
    V['g'] = V.pc.map(groep); V.loc[V.g.isna(), 'g'] = 'zonder ' + V.buurt; dak, belem, R, weg = {}, {}, {}, set()
    for f in F:
        c = os.path.basename(f)[:10]; pak = json.load(gzip.open(f)); geo = pak.get('geo') or {}; z = os.path.join(A.zon, c + '.json'); R[c] = json.load(open(os.path.join(A.uit, c + '.json')))
        dak.update({p[0]: p[3] * KWP_M2 for p in geo.get('p') or [] if p[3] is not None})
        weg |= {p['properties']['identificatie'] for p in pak['in']['pands'] if WEG.search(p['properties'].get('status') or '')}
        # ook een pand met een woning naast een andere functie, zoals een boerderij, doet niet mee
        weg |= {m[0] for v in pak['in']['vbos'] if 'woon' in (v['properties'].get('gebruiksdoel') or '') for p in v['properties'].get('pand') or [] if (m := re.search(r'\d{16}', str(p)))}
        if os.path.exists(z): belem.update({p: b[0] for p, b in json.load(open(z))['p'].items()})
    # een regel per pand en postcodegroep, met het verbruik van het net (woningen en kleine bedrijven)
    foto = grote_daken(A.foto, V, R, weg) if A.foto else {}; opfoto = {p for d in foto.values() for p in d}
    V['won'] = V.f == ''; V['zaak'] = ~V.won; alle = V.groupby('pand')[['won', 'zaak']].sum()
    D = V.groupby(['g', 'buurt', 'pand'], sort=False).agg(won=('won', 'sum'), zaak=('zaak', 'sum'), x=('x', 'mean'), y=('y', 'mean')).reset_index(); N = alle.loc[D.pand]; n = D.won.values + D.zaak.values
    kw = np.array([R[b]['w'].get(p, 0) for b, p in zip(D.buurt, D.pand)], float); kz, kg = np.array([[sum(v[i] for v in R[b]['u'].get(p, {}).values()) for i in (0, 1)] for b, p in zip(D.buurt, D.pand)], float).T
    D['kwhw'] = D.won * kw; D['kwhz'] = kz * D.zaak.values / np.maximum(N.zaak.values, 1)
    soort = np.where(N.won.values >= FLAT_VANAF, FLAT, np.where(N.won.values > 0, HUIS, BEDRIJF)); per = np.where(soort == BEDRIJF, n, np.maximum(D.won.values, 0))
    ruimte = D.pand.map(dak).astype(float).values * n / N.sum(axis=1).values; ruimte = np.minimum(np.where(np.isnan(ruimte), GEWOON[soort] * per, ruimte), MAX * n)
    # bedrijven zonder kleine aansluiting staan niet in het bestand; functies onder 30 m2 krijgen in de app geen blok
    m2 = V[V.zaak].groupby(['pand', 'f']).m2.sum().groupby('pand').max(); ruimte[(soort == BEDRIJF) & ((kz == 0) & (kg > 0) | (D.pand.map(m2).values < 30))] = 0
    groot = D.pand.isin(opfoto).values; ruimte[groot] = 0
    gewicht = np.minimum(ruimte, TOT[soort] * per) * BENUT[soort, (D.pand.map(belem).fillna(1).values >= 2) * 1]
    D['kwp'] = D['ew'] = D['ez'] = 0.; kwp, ew, ez = np.zeros(len(D)), np.zeros(len(D)), np.zeros(len(D)); nw, nz, X, Y = D.kwhw.values, D.kwhz.values, D.x.values * .61, D.y.values; som = collections.Counter()
    for g, ix in D.groupby('g').indices.items():
        net = nw[ix].sum() + nz[ix].sum()
        if g.startswith('zonder'): w = gewicht[ix].sum(); eigen = min(w * OPBRENGST * PER_KWH / (1 + PER_KWH), HOOGUIT * net)
        else: t = T.kwh[g]; deel = n[ix].sum() / T.n[g]; t *= deel if deel < .5 else 1; eigen = min(PER_KWH * t, HOOGUIT * net); w = (t + eigen) / OPBRENGST; som['teruglevering GWh'] += t / 1e6
        if w <= 0: continue
        ix = ix[np.argsort(X[ix] if np.ptp(X[ix]) > np.ptp(Y[ix]) else Y[ix], kind='stable')]; x = vul(w, gewicht[ix], ruimte[ix])
        for s in range(3):
            q = soort[ix] == s
            if x[q].sum() > 0: kwp[ix[q]] = installaties(x[q], GEWOON[s] * per[ix[q]], ruimte[ix[q]])
        thuis = x[soort[ix] != BEDRIJF].sum() / x.sum(); a, b = nw[ix].sum(), nz[ix].sum(); thuis = 1 if b <= 0 else 0 if a <= 0 else thuis
        if a > 0: ew[ix] = nw[ix] / a * eigen * thuis
        if b > 0: ez[ix] = nz[ix] / b * eigen * (1 - thuis)
        som['eigen GWh'] += eigen / 1e6
    kwp[groot] = 0   # hier geldt de telling op de foto, ook als er in de postcode geen ander dak is
    D['kwp'], D['ew'], D['ez'] = kwp, ew, ez; uit = {c: ({}, {}, {}) for c in R}
    for b, p, k, w, z, m in D.groupby(['buurt', 'pand'], sort=False)[['kwp', 'ew', 'ez', 'won']].sum().reset_index().itertuples(index=False):
        if k >= .05: uit[b][0][p] = round(float(k), 1)
        if m and w / m >= 5: uit[b][1][p] = round(w / m / 10) * 10
        if z >= 1: uit[b][2][p] = z
    for c, J in R.items():
        J['z'], J['e'] = uit[c][:2]; J.pop('f', None)
        if A.foto: J['f'] = foto.get(c, {})
        for p, u in J['u'].items():
            s = sum(v[0] for v in u.values()); q = uit[c][2].get(p, 0) / s if s else 0
            for f, v in u.items(): e = round(v[0] * q); u[f] = v[:3] + ([e] if e else [])
        json.dump(J, open(os.path.join(A.uit, c + '.json'), 'w'), separators=(',', ':'))
    for l, s in (('huizen', HUIS), ('flats', FLAT), ('bedrijven', BEDRIJF)): m = soort == s; som[f'MWp {l}'] = kwp[m].sum() / 1e3; som[f'{l} met panelen %'] = 100 * (kwp[m] >= .05).mean()
    som['MWp'] = kwp.sum() / 1e3; som['MWp grote daken'] = sum(sum(d.values()) for d in foto.values()) / 1e3; som['grote daken'] = len(opfoto); som['panden met panelen'] = (kwp >= .05).sum(); som['woningen'] = D.won.sum(); som['past niet MWp'] = np.maximum(kwp - ruimte, 0).sum() / 1e3
    print(A.gemeente, len(F), 'buurten', {k: round(float(v), 1) for k, v in som.items()}, flush=True)


if __name__ == '__main__': main()
