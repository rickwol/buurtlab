#!/usr/bin/env python3
"""Grote aansluitingen (meer dan 3 x 80 A): per buurt het gemeten verbruik en dagverloop, per gebouw een schatting met het soort gebruiker.

  python3 tools/grootverbruik.py --data ../buurtlab-data ../buurtlab-data-2 ../buurtlab-data-3 ../buurtlab-data-4 --reeksen reeksen \\
      --kv verbruiksdata-kv-2026.csv --tl terugleverdata-kv-2026.csv --laadpaal laadpaal.csv --cbs energie_postcode6_2022.csv \\
      --plaatsen plaatsen.parquet --cache cache [--uit map]

Vult verbruik/<buurtcode>.json aan, voor alle buurten tegelijk. Draai het dus na registerverbruik.py en zonnepanelen.py. Bronnen:
- reeksen: Energiegebiedsprofielen van de netbeheerders, 1 oktober 2025 t/m 30 september 2026. Per buurt een npz met af en inv in kWh per
  kwartier (-1 = niet gepubliceerd). Grote aansluitingen zijn daarin gemeten, kleine berekend: jaarverbruik x een profiel per netgebied;
- Liander, Verbruiksdata en Terugleverdata kleine aansluitingen, 1 januari 2026, en de laadpuntenlijst;
- CBS, Energielevering aan bedrijven per postcode-6, 2022: gemiddelde per bedrijfsadres, kleine en grote aansluitingen samen;
- RVO, Energie-efficientie datacentra 2026 (gegevens 2025): tools/datacenters.csv, met per datacenter het pand;
- soort gebruiker: Overture Places (april 2026) en TOP10NL (Kadaster, via PDOK); functie en oppervlakte uit de BAG.

1. Per buurt: gebiedsprofiel min de kleine aansluitingen = grote aansluitingen. Een meetfout gaat er eerst uit (zonder_meetfout). Het verloop van kleine aansluitingen volgt per netgebied uit de
   buurten zonder grote aansluiting (kleinste kwadraten op het verbruik van woningen, dat van kleine bedrijven en de teruglevering).
2. Per gebouw: m2 x kental naar soort en grootte (KENTAL), x 1,1 tot 2 als er een middenspanningskabel eindigt. De kentallen zijn tegelijk
   afgesteld op buurttotalen, op de pieken van Liander per station en op het CBS-cijfer per postcode. Datacenters staan in datacenters.csv:
   het verbruik in 2025 als RVO dat openbaar maakt, anders een kental per m2 computerruimte of per m2 in totaal (DC_ZAAL, DC_BVO).
3. Heeft de hele postcodegroep een CBS-cijfer, dan schuift de schatting de helft op (logaritmisch) naar het grootverbruik in die groep.
4. Daarna naar het gemeten buurttotaal, min het openbare verbruik van datacenters. Is dat lager, dan gaat alles de helft omlaag. Is het hoger, dan
   gaan alleen klanten met een eigen trafo omhoog: een kwart, en een datacenter de helft. Meer niet: het verschil zit meestal bij een paar gebouwen,
   en welke dat zijn is niet overal bekend. Dit past het best bij de stationspieken, het CBS-cijfer per postcode en het openbare verbruik van datacenters.
Het gemeten totaal gebruikt het script alleen in buurten met minstens drie gebouwen met een grote aansluiting (MINSTENS). Zo volgt er geen
verbruik van een enkel bedrijf uit.

Uitvoer: tweede getal in u = kWh van grote aansluitingen; s = soort gebruiker per pand en functie, als die bekend is (SOORT);
g = gemeten in de hele buurt: k kWh afname, m hoogste kwartier (kW), p verloop; en t, x, r hetzelfde voor teruglevering. Een verloop is base64
van 12 maanden x (werkdag, zaterdag, zon- en feestdag) x 24 uur, elk een byte (255 = het hoogste uur).
"""
import argparse, base64, bisect, collections, glob, gzip, json, os, pickle, re, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np, pandas as pd, shapely
from pyproj import Transformer
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from registerverbruik import PAAL, adressen, postcodes, register
from zonnepanelen import teruglevering

Q, MINSTENS = 35040, 3
NH = '358 361 362 363 373 375 376 377 383 384 385 388 392 394 396 399 400 402 405 406 415 417 420 431 432 437 439 441 448 450 451 453 473 479 498 532 852 880 1598 1696 1911 1942 1980'
ZH = '484 534 537 546 547 553 569 575 579 626 629 638 1525 1884 1892 1901 1916'
NETGEBIED = {**{f'{int(g):04}': 1 for g in NH.split()}, **{f'{int(g):04}': 2 for g in ZH.split()}}          # Friesland, Flevoland en Gelderland: 0
VRIJ = ['2025-12-25', '2025-12-26', '2026-01-01', '2026-04-06', '2026-04-27', '2026-05-14', '2026-05-25']    # tellen als zondag
# kWh per m2 bij 1.500 m2. De eerste rij volgt uit de functie in de BAG, de rest uit Overture of TOP10NL; die krijgen een code in s
FUNCTIE = dict(w='winkel', k='kantoor', z='zorg', o='onderwijs', l='logies', c='logies', i='bedrijf', s='sport', b='bijeenkomst', v='overig')
KENTAL = dict(winkel=60, kantoor=65, zorg=70, onderwijs=55, logies=80, bedrijf=45, sport=75, bijeenkomst=75, overig=45,
              supermarkt=170, hotel=120, ziekenhuis=120, zwembad=115, horeca=115, hogeronderwijs=65, opslag=65, productie=60, auto=45, grotewinkel=45, kerk=40, kas=17)
SOORT = dict(datacenter='d', supermarkt='m', hotel='h', ziekenhuis='z', zwembad='b', horeca='r', hogeronderwijs='u', opslag='o', productie='p', auto='a', grotewinkel='g', kerk='k', kas='s')
MACHT = dict(w=-.2, k=-.15, z=-.35, o=-.35, l=-.25, c=-.25, i=-.2, v=-.2, s=-.45, b=-.45)                     # x (m2 / 1.500) ^ macht
KABEL = dict(w=1.3, k=1.6, z=1.1, o=1.1, l=1.5, c=1.5, i=2, v=2, s=1.4, b=1.4)                               # x bij een middenspanningskabel
ADRES, OVERIG = 1.2, .5                  # stap 3: bedrijfsadressen per kleine aansluiting; deel van de andere bedrijfsadressen dat meetelt
CBS_DEEL, OMLAAG, OMHOOG, OMHOOG_DC = .5, .5, .25, .5   # macht waarmee de schatting opschuift: stap 3, en stap 4 als het buurttotaal lager of hoger is (datacenters apart)
EIGEN, EIGEN_KABEL = 100, 50             # kW: vanaf deze piek heeft een klant een eigen trafo, net als in de app; de tweede waarde als er een middenspanningskabel eindigt
# Overture: soort bij een categorie, op volgorde van voorrang; MAG: welke soorten bij welke functie passen
PLAATS = [(s, re.compile(r)) for s, r in [
    ('ziekenhuis', r'^hospital$|emergency_room'), ('zwembad', r'swimming_pool|water_park|skating_rink|ice_skating'),
    ('supermarkt', r'^supermarket$|^grocery_store$|organic_grocery|asian_grocery|butcher|cheese_shop|frozen_foods|^convenience_store'),
    ('hotel', r'^hotel$|^resort$|hostel|^motel'), ('hogeronderwijs', r'college_university|medical_school|research_institute|campus_building'),
    ('productie', r'food_beverage_|bakery_wholes|meat_wholes|dairy|brewery|distillery|winery|food_process|slaughter|metal|steel|machine_shop|welding|foundry|galvan|chemical|plastic|rubber|'
                  r'paper|glass_manu|pharmaceutical|cement|concrete|asphalt|sawmill|recycl|waste|manufactur|industrial|factory|print|packaging'),
    ('opslag', r'freight|storage|warehouse|distribut|logistic|moving_and|shipping_center|courier|transportation|wholesaler|cold_'),
    ('auto', r'auto|car_|tire|vehicle|motorcycle|gas_station|truck_|rv_|boat_|caravan'),
    ('grotewinkel', r'furniture|building_supply|hardware_store|nursery_and_garden|home_improvement|kitchen|bathroom|flooring|lighting_store|mattress|carpet|home_goods|appliance_store|tile_store'),
    ('horeca', r'restaurant|cafe|^bar$|pub$|_bar$|fast_food|bistro|eat_and_drink|diner|catering|lounge|night_club|dance_club|casino|bowling|coffee_shop|bakery$|snack'),
    ('kerk', r'church|mosque|temple|synagogue|place_of_worship')]]
# datacenters: tools/datacenters.csv. Is het verbruik niet openbaar, dan een kental per m2 computerruimte of per m2 in totaal: som van het verbruik
# gedeeld door som van de m2 van de 44 datacenters in de lijst van RVO met een openbaar verbruik, zonder Microsoft
DATACENTERS, DC_ZAAL, DC_BVO = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'datacenters.csv'), 5800, 1900
PIEK = pd.read_csv(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'profielen', 'profielen_2025.csv'), comment='#').max()
PROFIEL = dict(w='winkel', k='kantoor', z='kantoor', o='onderwijs', l='logies', c='logies', i='industrie', v='industrie', s='sport', b='sport')
MAG = dict(w=['supermarkt', 'grotewinkel', 'horeca'], k=['hogeronderwijs'], z=['ziekenhuis'], o=['hogeronderwijs'], l=['hotel'], c=[],
           i=['productie', 'opslag', 'auto', 'grotewinkel'], s=['zwembad'], b=['zwembad', 'horeca', 'kerk'], v=[])
TOP10 = [('kas', 'iv', r'kas, warenhuis'), ('zwembad', 'sbv', 'zwembad'), ('hogeronderwijs', 'bovkz', 'universiteit'), ('kerk', 'bv', 'kerk|moskee|synagoge|klooster|religieus'), ('ziekenhuis', 'zkv', r'(^|\|)ziekenhuis')]
FOUT = 5                                 # meetfout: afname en teruglevering tegelijk meer dan zoveel keer hun 98%-waarde, en beide boven 1 MW
RD = Transformer.from_crs(4326, 28992, always_xy=True)
rd = lambda g: shapely.transform(g, lambda a: np.column_stack(RD.transform(a[:, 0], a[:, 1])))


def bewaard(pad, maak):
    if os.path.exists(pad): return pickle.load(open(pad, 'rb'))
    x = maak(); pickle.dump(x, open(pad, 'wb')); return x


def zonder_meetfout(c, af, inv):
    """kwartieren waarin afname en teruglevering tegelijk ver boven al het andere liggen, krijgen de waarde van een week eerder"""
    if af is None or inv is None: return af, inv
    fout = np.flatnonzero((af > FOUT * np.quantile(af, .98)) & (inv > FOUT * np.quantile(inv, .98)) & (np.minimum(af, inv) > 250))
    for i in fout: af[i], inv[i] = af[i - 672], inv[i - 672]
    if len(fout): print(f'{c}: meetfout in {len(fout)} kwartieren vervangen', flush=True)
    return af, inv


def omtrek(panden, mappen):
    """omtrek in RD van de gevraagde panden, uit de buurtpakketten"""
    O = {}
    for f in (f for d in mappen for f in glob.glob(os.path.join(d, 'pakketten', 'BU*.json.gz'))):
        for q in json.load(gzip.open(f))['in']['pands']:
            p = q['properties']['identificatie']
            if p in panden and p not in O and q.get('geometry'): O[p] = shapely.make_valid(rd(shapely.from_geojson(json.dumps(q['geometry']))))
    return O


def top10(G):
    """gebouwen met een bijzondere soort uit TOP10NL, in vakken van 0,03 x 0,02 graad waar die panden staan"""
    B = 'https://api.pdok.nl/kadaster/brt-top10nl/ogc/v1/collections/gebouw_vlak/items?f=json&limit=1000&bbox='; c = shapely.centroid(G); x, y = RD.transform(shapely.get_x(c), shapely.get_y(c), direction='INVERSE')

    def haal(v):
        u, R = B + ','.join(f'{w:.4f}' for w in (v[0] * .03, v[1] * .02, v[0] * .03 + .03, v[1] * .02 + .02)), []
        while u:
            for t in range(6):
                try: d = json.load(urllib.request.urlopen(u, timeout=60)); break
                except Exception:
                    if t == 5: raise
                    time.sleep(2 * (t + 1))
            R += [(f['id'], f['properties']['typegebouw'], json.dumps(f['geometry'])) for f in d['features'] if f['properties'].get('typegebouw') not in (None, 'overig')]
            u = next((l['href'] for l in d['links'] if l['rel'] == 'next'), None)
        return R
    with ThreadPoolExecutor(3) as ex: return list({r[0]: r[1:] for q in ex.map(haal, sorted({(int(a // .03), int(b // .02)) for a, b in zip(x, y)})) for r in q}.values())


def soorten(E, A, mappen):
    """soort gebruiker per pand en functie, en het glasoppervlak dat bij een kas hoort"""
    uniek = E.pand.unique(); O = bewaard(os.path.join(A.cache, 'omtrek.pkl'), lambda: omtrek(set(uniek), mappen)); P = [p for p in uniek if p in O]; G = np.array([O[p] for p in P], object); boom = shapely.STRtree(G)
    L = pd.read_parquet(A.plaatsen, columns=['naam', 'cat', 'conf', 'status', 'lon', 'lat']); L = L[(L.conf > .45) & (L.status != 'permanently_closed')]; x, y = RD.transform(L.lon.values, L.lat.values)
    i, j = boom.query_nearest(shapely.points(x, y), max_distance=12, all_matches=False); ov = collections.defaultdict(set)
    cat = L['cat'].fillna('').values
    for a, b in zip(i, j):
        s = next((s for s, k in PLAATS if k.search(cat[a])), None)
        if s: ov[P[b]].add(s)
    T = bewaard(os.path.join(A.cache, 'top10.pkl'), lambda: top10(G)); tg = shapely.make_valid(rd(shapely.from_geojson([t[1] for t in T]))); a, b = shapely.STRtree(tg).query(G, predicate='intersects')
    o = shapely.area(shapely.intersection(G[a], tg[b])); ok = o > .3 * np.minimum(shapely.area(G[a]), shapely.area(tg[b])); tt = {}
    for k in np.argsort(o): tt.update({P[a[k]]: T[b[k]][0]} if ok[k] else {})
    k = tg[[i for i, t in enumerate(T) if 'kas, warenhuis' in t[0]]]; n, m = boom.query_nearest(k, max_distance=250, all_matches=False); glas = pd.Series(shapely.area(k)[n]).groupby(np.array(P, object)[m]).sum()

    def soort(p, f):
        s = next((s for s, fs, r in TOP10 if f in fs and re.search(r, tt.get(p, ''))), None); v = ov.get(p, ())
        return s or next((s for s in MAG[f] if s in v), FUNCTIE[f])
    print(f'{len(P)} panden, waarvan {len(ov)} met een bekend soort bedrijf en {len(tt)} met een soort in TOP10NL; {k.size} kassen', flush=True)
    return [soort(p, f) for p, f in zip(E.pand, E.f)], E.pand.map(glas).fillna(0).values


def datacenters(E):
    """verbruik van datacenters in MWh: openbaar (vast), of volgens het kental. Heeft een pand meer oppervlakte dan het datacenter, dan telt de rest als gewoon bedrijf"""
    D = pd.read_csv(DATACENTERS, sep=';', comment='#', dtype={'pand': str}); D['e'] = D.kwh.fillna(D.zaal * DC_ZAAL).fillna(D.bvo * DC_BVO) / 1e3
    D = D.assign(vast=D.kwh.notna(), m2=D.bvo.fillna(np.inf)).groupby('pand').agg(e=('e', 'sum'), vast=('vast', 'all'), m2=('m2', 'sum'))
    i = E[E.pand.isin(D.index)].sort_values('m2', kind='stable').drop_duplicates('pand', keep='last').index; d = D.loc[E.pand[i]]; m = E.m2[i].values
    E['vast'] = False; E.loc[i, 'e'] = d.e.values + E.e[i].values * (1 - d.m2.values / m).clip(0); E.loc[i, 'vast'] = d.vast.values; E.loc[i, 's'] = 'datacenter'
    E.loc[i, 'm2'] = np.where(np.isfinite(d.m2.values) & (m < d.m2.values / 10), d.m2.values, m)          # soms staat in de BAG alleen een bijgebouw
    return E


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--data', nargs='+', required=True); ap.add_argument('--uit', help='map voor de nieuwe bestanden, met per datarepo een verbruik/; standaard de datarepos zelf')
    for k in ('reeksen', 'kv', 'tl', 'laadpaal', 'cbs', 'plaatsen', 'cache'): ap.add_argument('--' + k, required=True)
    A = ap.parse_args(); os.makedirs(A.cache, exist_ok=True); F = {os.path.basename(f)[:10]: f for d in A.data for f in sorted(glob.glob(os.path.join(d, 'verbruik', 'BU*.json')))}; J = {c: json.load(open(f)) for c, f in F.items()}
    kop = {c: json.load(open(p)) if os.path.exists(p := F[c].replace('verbruik', 'koppeling')) else {} for c in F}; K, T = register(A.kv), teruglevering(A.tl)

    def groepen(X):
        b, e = X.index.tolist(), X.POSTCODE_EIND.tolist()

        def g(p):
            i = bisect.bisect_right(b, p) - 1 if isinstance(p, str) else -1
            return b[i] if i >= 0 and p <= e[i] else None
        return g
    kg, tg = groepen(K), groepen(T); L = pd.read_csv(A.laadpaal, sep=';', dtype=str, encoding='utf-8-sig').drop_duplicates('MARKETEVALUATIONPOINT_EAN'); palen = L.STREETADDRESS_POSTALCODE.str.replace(' ', '').map(kg).value_counts()
    C = pd.read_csv(A.cbs, sep=';', na_values='.', index_col=0)[['Gemiddelde_elektriciteitslevering_woningen', 'Gemiddelde_elektriciteitslevering_bedrijven']].set_axis(['won', 'zaak'], axis=1)

    # alle adressen met hun postcode
    V = []
    for g in sorted({c[2:6] for c in F}):
        v = bewaard(os.path.join(A.cache, f'adressen_GM{g}.pkl'), lambda: adressen(sorted(f for d in A.data for f in glob.glob(os.path.join(d, 'pakketten', f'BU{g}*.json.gz'))))); P = postcodes(os.path.join(A.cache, f'pc_GM{g}.pkl'), v); pc = list(P)
        i, j = shapely.STRtree(shapely.from_geojson([P[q][1] for q in pc])).query(shapely.points(v.x.values, v.y.values), predicate='intersects'); v['pc'] = None; v.loc[v.index[i], 'pc'] = np.array(pc)[j]; V.append(v)
    V = pd.concat(V, ignore_index=True); V['won'] = V.f == ''; u = V.pc.dropna().unique(); V['g'], V['tg'] = V.pc.map({p: kg(p) for p in u}), V.pc.map({p: tg(p) for p in u}); print(len(F), 'buurten,', len(V), 'adressen', flush=True)

    # een datacenter heeft altijd een grote aansluiting, ook als het adres in een postcode met kleine aansluitingen ligt
    dc = set(pd.read_csv(DATACENTERS, sep=';', comment='#', dtype={'pand': str}).pand)
    for (c, p), a in V[V.pand.isin(dc) & ~V.won].groupby(['buurt', 'pand']):
        u = J[c]['u'].setdefault(p, {}); m = a.groupby('f').m2.sum()
        if not any(x[2] > 0 for x in u.values()): u[m.idxmax()] = [0, 0, round(m.max())]

    # per buurt in MWh: woningen, kleine bedrijven, laadpalen en teruglevering, allemaal kleine aansluitingen
    R = pd.DataFrame(index=sorted(F)); n = V[V.won].groupby(['buurt', 'pand']).size(); w = pd.Series([J[b]['w'].get(p, 0) * k / 1e3 for (b, p), k in n.items()], n.index); R['won'] = w.groupby(level=0).sum().reindex(R.index).fillna(0)
    R['zaak'] = [sum(v[0] for d in J[c]['u'].values() for v in d.values()) / 1e3 for c in R.index]; R['paal'] = [len(kop[c].get('l') or []) * PAAL / 1e3 for c in R.index]; R['klein'] = R.won + R.zaak + R.paal; R['n'] = n.groupby(level=0).sum().reindex(R.index).fillna(0)
    v = V[V.tg.notna()]; R['terug'] = (v.tg.map(T.kwh) / v.groupby('tg').x.transform('size') / 1e3).groupby(v.buurt).sum().reindex(R.index).fillna(0); R['panden'] = [sum(any(v[2] > 0 for v in d.values()) for d in J[c]['u'].values()) for c in R.index]
    R['net'] = [NETGEBIED.get(c[2:6], 0) for c in R.index]; R['ruis'] = np.hypot(.03 * R.klein, 20); X = np.column_stack([R.won, R.terug, R.zaak + R.paal])

    # 1. grote aansluitingen = gebiedsprofiel min kleine aansluitingen
    def reeks(c):
        p = os.path.join(A.reeksen, c + '.npz')
        if not os.path.exists(p): return None, None
        z = np.load(p); return zonder_meetfout(c, *[None if (z[k] < 0).any() else z[k].astype(float) for k in ('af', 'inv')])
    S = {c: reeks(c) for c in R.index[R.panden == 0]}; t = pd.date_range('2025-09-30 22:00', periods=Q, freq='15min', tz='UTC').tz_convert('Europe/Amsterdam'); zon = (t.dayofweek == 6) | t.strftime('%Y-%m-%d').isin(VRIJ)
    vak = ((t.month - 1) * 72 + np.where(zon, 2, np.where(t.dayofweek == 5, 1, 0)) * 24 + t.hour).values; uren = np.maximum(np.bincount(vak, minlength=864), 1); PK = {}; gem = {}

    def verloop(y):
        h = np.maximum(np.bincount(vak, y, 864) / uren, 0); return base64.b64encode(np.round(h / h.max() * 255).astype(np.uint8).tobytes()).decode()
    for k in range(3):
        i = [a for a, c in enumerate(R.index) if c in S and R.net.iloc[a] == k and S[c][0] is not None and R.n.iloc[a] > 100 and R.klein.iloc[a] > 300 and .97 < S[c][0].sum() / 1e3 / R.klein.iloc[a] < 1.16]
        Y = np.array([S[R.index[a]][0] for a in i]); w = 1 / np.sqrt(R.klein.values[i])[:, None]; goed = np.ones(len(i), bool)
        for _ in range(4): B = np.linalg.lstsq((X[i] * w)[goed], (Y * w)[goed], rcond=None)[0]; e = np.abs(Y - X[i] @ B).sum(axis=1) / Y.sum(axis=1); goed = e < 1.8 * np.median(e)
        j = [a for a, c in enumerate(R.index) if c in S and R.net.iloc[a] == k and S[c][1] is not None and R.terug.iloc[a] > 100 and abs(S[c][1].sum() / 1e3 / R.terug.iloc[a] - 1) < .15]
        PK[k] = B, np.sum([S[R.index[a]][1] for a in j], axis=0) / R.terug.values[j].sum(); print(f'netgebied {k}: afname uit {goed.sum()} buurten zonder grote aansluiting (rest per kwartier {100 * np.median(e[goed]):.1f}%), teruglevering uit {len(j)}', flush=True)
    R['T'] = np.nan
    for a, r in enumerate(R.itertuples()):
        if r.panden < MINSTENS: continue
        af, inv = reeks(r.Index); B, b = PK[r.net]
        if af is None: continue
        y = af - X[a] @ B; T_ = y.sum() / 1e3; R.loc[r.Index, 'T'] = T_
        if T_ < max(4 * r.ruis, 150): continue
        q = dict(k=round(T_ * 1e3), m=round(y.max() * 4), p=verloop(y))
        if inv is not None:
            y = inv - r.terug * b; Tt = y.sum() / 1e3
            if Tt > max(.12 * r.terug, 20): q.update(t=round(Tt * 1e3), x=round(y.max() * 4), r=verloop(y))
        gem[r.Index] = q
    print(f'gemeten in {len(gem)} buurten: {sum(q["k"] for q in gem.values()) / 1e9:.2f} TWh afname, {sum(q.get("t", 0) for q in gem.values()) / 1e9:.2f} TWh teruglevering', flush=True)

    # 2. schatting per gebouw en functie, in MWh
    E = pd.DataFrame([(c, p, f, v[2]) for c in R.index for p, d in J[c]['u'].items() for f, v in d.items() if v[2] > 0], columns=['c', 'pand', 'f', 'm2']); kabel = {p for q in kop.values() for p in q.get('k') or []}
    E['s'], glas = soorten(E, A, A.data); m = np.maximum(np.where(E.s == 'kas', np.maximum(glas, E.m2), E.m2), 30); E['e'] = E.s.map(KENTAL) * (m / 1500) ** E.f.map(MACHT) * np.where(E.pand.isin(kabel), E.f.map(KABEL), 1) * m / 1e3

    E = datacenters(E)

    # 3. grootverbruik per postcodegroep volgens het CBS: gemiddelde x bedrijfsadressen, min het kleinverbruik van bedrijven
    Z = V[~V.won & V.g.notna()].copy(); Z['cbs'] = Z.pc.map(C.zaak); W = V[V.won & V.g.notna()].groupby('pc').size(); W = pd.DataFrame(dict(n=W, kwh=W * C.won.reindex(W.index).fillna(2700), g=[kg(p) for p in W.index])).groupby('g')[['n', 'kwh']].sum()
    H = Z.groupby('g').agg(n=('m2', 'size'), som=('cbs', 'sum'), heel=('cbs', lambda s: s.notna().all())); H = H[H.heel & (H.n >= 5)]; pal = palen.reindex(H.index).fillna(0); won = W.reindex(H.index).fillna(0)
    klein = (K.n.reindex(H.index) - won.n - pal).clip(0, H.n) / H.n; H['groot'] = (H.som * (ADRES * klein + OVERIG * (1 - klein)) - (K.kwh.reindex(H.index) - won.kwh - PAAL * pal).clip(lower=0)).clip(lower=0) / 1e3
    E['g'] = E.pand.map(V[~V.won & V.g.notna()].groupby(['pand', 'g']).m2.sum().reset_index().sort_values('m2', kind='stable').drop_duplicates('pand', keep='last').set_index('pand').g)
    E['e'] *= (((E.g.map(H.groot) + 20) / (E.groupby('g').e.transform('sum') + 20)).clip(.05, 20) ** CBS_DEEL).fillna(1).where(~E.g.isin(E.g[E.s == 'datacenter']), 1)   # niet in een postcode met een datacenter

    # 4. een stap naar het buurttotaal. Openbaar verbruik staat vast, en omhoog gaan alleen klanten met een eigen trafo
    piek = (E.e / 8.76 * E.f.map(PROFIEL).map(PIEK)).groupby(E.pand).transform('sum'); eigen = piek >= np.where(E.pand.isin(kabel), EIGEN_KABEL, EIGEN); vast = E.e.where(E.vast, 0).groupby(E.c).transform('sum')
    f = (np.maximum(E.c.map(R['T']) - vast, E.c.map(R.ruis) / 2) / E.e.where(~E.vast, 0).groupby(E.c).transform('sum')).clip(.02, 20)
    E['e'] *= (f ** np.where(f < 1, OMLAAG, np.where(E.s == 'datacenter', OMHOOG_DC, np.where(eigen, OMHOOG, 0)))).fillna(1).where(~E.vast, 1)
    print(f'geschat per gebouw samen {E.e.sum() / 1e6:.2f} TWh, waarvan {E.e[E.c.isin(gem)].sum() / 1e6:.2f} in de buurten met een gemeten totaal; soort bekend voor {100 * E.m2[E.s.isin(SOORT)].sum() / E.m2.sum():.0f}% van de m2', flush=True)
    for q in J.values(): q.update({'s': {}} if 's' in q else {})
    for r in E.itertuples():
        J[r.c]['u'][r.pand][r.f][1] = max(1, round(r.e * 1e3))
        if r.s == 'datacenter': J[r.c]['u'][r.pand][r.f][2] = round(r.m2)
        if r.s in SOORT: J[r.c].setdefault('s', {}).setdefault(r.pand, {})[r.f] = SOORT[r.s]
    for c, f in F.items():
        if not J[c].get('s', 1): del J[c]['s']
        if c in gem: J[c]['g'] = gem[c]
        p = os.path.join(A.uit, os.path.basename(os.path.dirname(os.path.dirname(os.path.abspath(f)))), 'verbruik', c + '.json') if A.uit else f; os.makedirs(os.path.dirname(p), exist_ok=True); json.dump(J[c], open(p, 'w'), separators=(',', ':'))


if __name__ == '__main__': main()
