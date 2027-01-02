#!/usr/bin/env python3
"""Leidt af hoeveel stroom airco's in woningen vragen, om te koelen en om te verwarmen.

Gebruik:
  python3 tools/airco.py --reeksen reeksen --knmi uurgeg_260_2021-2030.txt \\
      --data ../buurtlab-data ../buurtlab-data-2 ../buurtlab-data-3 ../buurtlab-data-4

--reeksen  map met per buurt een npz met de afname (af) en de teruglevering (inv) in kWh per kwartier, 1 oktober 2025 tot en met 30 september 2026,
           uit de Energiegebiedsprofielen van de netbeheerders. Hoort niet in de repo.
--knmi     uurwaarden van De Bilt (KNMI, station 260). De reeks moet de winter van 2025-2026 en de hittegolf van juni 2026 bevatten.
--json     schrijft de cijfers voor figuur 11 van de verantwoording (verantwoording/bron/airco.json).

Koelen. Buurten met vrijwel alleen woningen. Per uur van de dag hangt de vraag af van D: de graden boven 20 °C van een uitgesmeerde buitentemperatuur
(halfwaardetijd 18 uur). Weekend en seizoen zitten ook in de vergelijking. 's Avonds en 's nachts telt de afname. Overdag telt afname min teruglevering, bij
gelijke straling, want eigen zonnestroom drukt de afname; panelen leveren 0,35% minder per graad. De uitkomst per woning, gedeeld door het deel van de
woningen met een airco, is de vraag per woning met een airco. Die hoort bij het jaarverbruik in deze buurten en schaalt daarmee: kleine aansluitingen zijn in de
gebiedsprofielen berekend als jaarverbruik maal een profiel per netgebied.

Verwarmen. De stroom per vaste airco per jaar komt van het CBS (85523NED) en de uren van de dag van TNO (2026 R10085, figuur 4.9 en 4.11). De meting is hier alleen
een toets: hoeveel harder stijgt de vraag 's avonds met de kou dan 's nachts, en hoeveel daarvan zouden de airco's verklaren?"""
import argparse, glob, gzip, json, os, re
import numpy as np, pandas as pd
from shapely.geometry import shape, Point
from shapely.prepared import prep

HALF, GRENS, STOOK = 18, 20, 15.5                 # uur, °C, °C
VAST = dict(west=7.8, overig=12.7)                # % van de woningen met een vaste airco, CBS 2023: provincies gewogen naar woningen in het Liander-gebied
NL23, NL26, NLZOMER = 12.3, 21., 22.5             # % landelijk: CBS-enquête 2023; 1 januari 2026 (CBS: 1,74 miljoen in woningen); medio 2026
MOBIEL = .46                                      # mobiele airco's per vaste airco (CBS 2023: 5,7 tegen 12,3%)
KWH = 450                                         # kWh stroom per vaste airco per jaar om te verwarmen
JAAR = 3500                                       # kWh per jaar van de woning waarvoor de vraag per graad geldt
DAGDEEL = np.array([.15]*6 + [.5]*3 + [.6]*3 + [.65]*3 + [.9]*3 + [1]*5 + [.15])  # verwarmen per uur, avond = 1
WEST = (852, 880, 1525, 1598, 1696, 1884, 1892, 1901, 1911, 1916, 1942, 1980)
west = lambda c: 358 <= int(c[2:6]) <= 638 or int(c[2:6]) in WEST                 # Noord- en Zuid-Holland
WEG = re.compile('ingetrokken|gevormd|ten onrechte', re.I)


def woningen(f):
    """Woningen binnen de buurtgrens; een pakket bevat ook adressen net erbuiten."""
    I = json.load(gzip.open(f))['in']; B = prep(shape(I['buurt']['geometry'])); n = 0
    for v in I['vbos']:
        q = v['properties']
        if str(q.get('gebruiksdoel')).startswith('woonfunctie') and not WEG.search(q.get('status') or '') and v.get('geometry'): n += B.contains(Point(v['geometry']['coordinates']))
    return n


def woonbuurten(data, reeksen):
    """Som van de buurten zonder grote aansluiting en met hooguit 15% van het verbruik bij kleine bedrijven: afname, teruglevering, woningen, buurten."""
    R = {k: [np.zeros(35040), np.zeros(35040), 0, 0] for k in ('west', 'overig')}
    for d in data:
        for f in sorted(glob.glob(os.path.join(d, 'verbruik', 'BU*.json'))):
            c = os.path.basename(f)[:10]; p = os.path.join(reeksen, c + '.npz')
            if not os.path.exists(p): continue
            u = json.load(open(f))['u']
            if sum(y[1] for a in u.values() for y in a.values() if len(y) > 1) > 0: continue
            z = np.load(p); af = z['af'].astype(float)
            if (af < 0).any() or af.sum() < 5e5 or sum(y[0] for a in u.values() for y in a.values()) > .15 * af.sum(): continue
            r = R['west' if west(c) else 'overig']; r[0] += af; r[1] += z['inv']; r[2] += woningen(os.path.join(d, 'pakketten', c + '.json.gz')); r[3] += 1
    R['alles'] = [a + b for a, b in zip(R['west'], R['overig'])]; return R


def knmi(pad):
    L = open(pad).read().split('\n'); i = max(k for k, l in enumerate(L) if l.startswith('# STN')); h = [x.strip(' #') for x in L[i].split(',')]
    D = pd.DataFrame([[x.strip() for x in l.split(',')] for l in L[i+1:] if l.strip() and l[0] != '#'], columns=h); n = lambda k: pd.to_numeric(D[k], errors='coerce').values
    t = pd.to_datetime(D.YYYYMMDD, format='%Y%m%d', utc=True) + pd.to_timedelta(D.HH.astype(int) - 1, unit='h')
    T = pd.DataFrame({'T': n('T') / 10, 'Q': n('Q') / 360}, index=pd.DatetimeIndex(t)).tz_convert('Europe/Amsterdam'); T.index = T.index.tz_localize(None)
    T = T[~T.index.duplicated()].asfreq('h').interpolate(limit=2); T['G'] = T['T'].ewm(halflife=HALF, adjust=False).mean(); return T


def regressie(X, y):
    """Coëfficiënt en standaardfout van de laatste kolom, en de voorspelling zonder die kolom."""
    X = np.column_stack(X).astype(float); c = np.linalg.lstsq(X, y, rcond=None)[0]; e = y - X @ c
    return c[-1], np.sqrt((e**2).sum() / (len(y) - X.shape[1]) * np.linalg.pinv(X.T @ X)[-1, -1]), y - c[-1] * X[:, -1] - e, e


def koelen(af, inv, T, van='2026-05-01', tot='2026-07-05 23:00', half=HALF, grens=GRENS):
    D = (T['T'].ewm(halflife=half, adjust=False).mean() - grens).clip(lower=0); R = {}; rest = []
    for h in range(24):
        dag = 6 <= h < 21; y = (af - inv if dag else af)[van:tot]; y = y[y.index.hour == h]; t = y.index; n = (t - pd.Timestamp(van)).days.values / 30
        X = [np.ones(len(y)), t.dayofweek == 5, t.dayofweek == 6, n, n**2]; q = T.Q.reindex(t).values; f = 1 - .0035 * (T['T'].reindex(t).values - 20)
        if dag: X += [q * f, q**2 * f]
        a, se, basis, e = regressie(X + [D.reindex(t).values], y.values); R[h] = (a * 1000, se * 1000, pd.Series(basis, t)); rest += list(e) if not dag else []
    return R, np.sqrt(np.mean(np.square(rest)))


def kou(y, T, van='2025-11-01', tot='2026-02-28 23:00'):
    """Extra vraag per graad kouder, per uur van de dag (W), buiten de kerstvakantie."""
    y = y[van:tot]; y = y[(y.index < '2025-12-20') | (y.index >= '2026-01-05')]; R = []
    for h in range(24):
        z = y[y.index.hour == h]; t = z.index; n = (t - pd.Timestamp('2025-12-21')).days.values / 30
        X = [np.ones(len(z))] + [t.dayofweek == k for k in range(1, 7)] + [n, n**2, n**3] + ([T.Q.reindex(t).values] if 7 <= h <= 19 else [])
        R.append(regressie(X + [-T.G.reindex(t).values], z.values)[0] * 1000)
    return np.array(R)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('--reeksen', required=True); a.add_argument('--knmi', required=True); a.add_argument('--data', nargs='+', required=True); a.add_argument('--json'); a = a.parse_args(); F = {}
    T = knmi(a.knmi); R = woonbuurten(a.data, a.reeksen); t = pd.date_range('2025-10-01', periods=35040, freq='15min'); uur = lambda x, n: pd.Series(x * 4 / n, t).resample('h').mean()
    Y = {k: (uur(r[0], r[2]), uur(r[1], r[2])) for k, r in R.items()}
    deel = {k: VAST[k] / NL23 * NLZOMER * (1 + MOBIEL) for k in VAST}; w = R['west'][2] / R['alles'][2]; deel['alles'] = w * deel['west'] + (1 - w) * deel['overig']
    jaar = {k: r[0].sum() / r[2] / JAAR for k, r in R.items()}  # afname per woning per jaar, 3.500 kWh = 1
    for k, r in R.items(): print(f'{k}: {r[3]} buurten, {r[2]} woningen, {jaar[k] * JAAR:.0f} kWh per woning per jaar; medio 2026 heeft {deel[k]:.1f}% een vaste of mobiele airco, op 1 januari {deel[k] / (1 + MOBIEL) * NL26 / NLZOMER:.0f}% een vaste')
    print('\nKOELEN. Restfout 21-6 uur (W per woning) per halfwaardetijd en drempel:')
    for hl in (6, 12, 18, 24, 36): print(f'  {hl:2d} uur:', '  '.join(f'{g} °C {koelen(*Y["alles"], T, half=hl, grens=g)[1]*1000:.1f}' for g in (17, 18, 19, 20, 21, 22)))
    K = {k: koelen(*Y[k], T)[0] for k in Y}; c = np.array([K['alles'][h][0] for h in range(24)]); s = np.array([K['alles'][h][1] for h in range(24)]); h = np.arange(24) + .5
    X = np.column_stack([np.ones(24), np.cos(2*np.pi*h/24), np.sin(2*np.pi*h/24)]); b = np.linalg.lstsq(X / s[:, None], c / s, rcond=None)[0]; amp, top = np.hypot(b[1], b[2]), (np.arctan2(b[2], b[1]) * 24 / 2 / np.pi) % 24
    print('  W per graad per woning, per uur:', c.round(0)); f = 100 / deel['alles'] / jaar['alles']
    print(f'  per woning met een airco en {JAAR} kWh per jaar: gemiddeld {b[0]*f:.0f} W per graad, plus of min {amp*f:.0f} W, hoogst om {top:.1f} uur')
    app = lambda u: 64 + 13 * np.cos(2 * np.pi * (u - 18) / 24); D = (T.G - GRENS).clip(lower=0)
    print('  toets, 22-24 uur, extra kW per woning: gemeten | model')
    for d in ('2026-05-26', '2026-06-19', '2026-06-24', '2026-06-25', '2026-06-26', '2026-06-27'):
        u = pd.date_range(d + ' 22:00', periods=2, freq='h'); print('   ', d, f'{T["T"][d].max():.0f} °C', '  '.join(f'{k} {np.mean([Y[k][0][x] - K[k][x.hour][2][x] for x in u]):.2f} | {np.mean([D[x] * app(x.hour + .5) for x in u]) * deel[k] * jaar[k] / 1e5:.2f}' for k in Y))
    for k in VAST:  # per avond: uitgesmeerde temperatuur en extra vraag tussen 22 en 24 uur (W per woning)
        x = pd.concat([pd.DataFrame({'g': T.G.reindex(K[k][h][2].index), 'y': (Y[k][0].reindex(K[k][h][2].index) - K[k][h][2]) * 1000}) for h in (22, 23)]); x = x.groupby(x.index.date).mean()
        F[k] = {'deel': round(deel[k] * jaar[k], 1), 'punten': x.round(1).values.tolist()}
    for j in (2022, 2023, 2024, 2025): x = D[str(j)]; print(f'  {j}: {(x * app(x.index.hour + .5)).sum() / 1000:.0f} kWh per woning met een airco (bij 3.500 kWh), hoogste uur {(x * app(x.index.hour + .5)).max() / 1000:.2f} kW')
    print('\nVERWARMEN'); g = (STOOK - T.G).clip(lower=0) * DAGDEEL[T.index.hour]; v = g / g['2025'].sum() * KWH
    print('  kW per vaste airco in de avond bij', ', '.join(f'{x} °C {(STOOK - x) / g["2025"].sum() * KWH:.2f}' for x in (10, 5, 0, -5, -10)), '| hoogste uur 2025 %.2f' % v['2025'].max())
    for k in Y:
        m = kou(Y[k][0], T); p = kou(v, T); vast = deel[k] / (1 + MOBIEL) / 100
        print(f'  {k}: W per graad kouder per woning, 1-5 uur {m[1:5].mean():.1f}, 18-23 uur {m[18:23].mean():.1f}; de stijging \'s avonds is {m[18:23].mean() - m[1:5].mean():.1f} hoger, airco\'s verklaren {vast * (p[18:23].mean() - p[1:5].mean()):.1f}'); F['kou_' + k] = [m.round(1).tolist(), (vast * p).round(1).tolist()]
    if a.json: json.dump(F, open(a.json, 'w'), separators=(',', ':'))


if __name__ == '__main__': main()
