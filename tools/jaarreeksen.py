"""Maakt profielen/profielen_2025.csv en zet profielen/spreiding.bin op de kalender van 2025. Uitgangspunt is profielen/bron_2024.csv, met alle
reeksen op de kalender van 2024 in lokale tijd (profielen/naar_lokaal.py).

- Temperatuur en zon: uurwaarden van het KNMI in De Bilt (station 260) over 2025.
  Zon: globale straling per uur, met de stand van de zon verdeeld over kwartieren en gesplitst in directe en diffuse straling (Erbs). Daaruit volgt
  de instraling op zes dakvlakken (MIX, een aanname) en het vermogen, met 0,4% verlies per graad boven 25 graden celtemperatuur.
  Toets: over 2024 is de correlatie met het zonprofiel uit LIEV WP4 per kwartier 0,95. Dat profiel volgt het weer van 2024 (correlatie per dag met
  het KNMI 0,99, met andere jaren 0,66 tot 0,74).
- Wonen: standaardprofielen elektriciteit 2025 van NEDU, samengevoegd zoals in tools/woonprofiel.py.
- Bedrijven, laadprofielen, day-ahead-prijs en spreiding: elke dag van 2025 krijgt de dag van 2024 met dezelfde weekdag, een of twee dagen verderop.
  Feestdagen krijgen dezelfde feestdag. De prijzen zijn dus die van 2024.

Gebruik: python3 tools/jaarreeksen.py uurgeg_260_2021-2030.txt "Standaardprofielen elektriciteit 2025 versie 1.00.csv"
Nodig: numpy, pandas, pvlib. Draai daarna python3 profielen/maak_bin.py."""
import csv, datetime as dt, os, sys
import numpy as np, pandas as pd, pvlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import woonprofiel
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'profielen'); J = 2025; LAT, LON = 52.10, 5.18
MIX = [(35, 180, .34), (35, 135, .16), (35, 225, .16), (35, 90, .10), (35, 270, .10), (12, 180, .14)]  # helling, richting, aandeel
FEEST = {2024: [(1, 1), (4, 1), (4, 27), (5, 9), (5, 20), (12, 25), (12, 26)], 2025: [(1, 1), (4, 21), (4, 26), (5, 29), (6, 9), (12, 25), (12, 26)]}
SCHUIF = ['winkel', 'kantoor', 'onderwijs', 'logies', 'industrie', 'sport', 'ev_normaal', 'ev_netbewust', 'ev_pooling', 'ev_v2g', 'prijs', 'woon_liev']

def knmi(pad):
    L = open(pad).readlines(); k = [i for i, l in enumerate(L) if l.startswith('# STN')][-1]; h = [x.strip(' #\n') for x in L[k].split(',')]
    X = pd.DataFrame([[x.strip() for x in l.split(',')] for l in L[k + 1:] if l.strip() and l[0] != '#'], columns=h)
    t = pd.to_datetime(X.YYYYMMDD, format='%Y%m%d', utc=True) + pd.to_timedelta(X.HH.astype(int) - 1, unit='h')  # begin van het uur, UTC
    return pd.DataFrame({'T': pd.to_numeric(X['T']).values / 10, 'Q': pd.to_numeric(X['Q']).values}, index=pd.DatetimeIndex(t))

def lokaal(s, jaar):  # UTC -> kloktijd: het ontbrekende uur in maart wordt ingevuld, van het dubbele uur in oktober telt het eerste
    s = s.copy(); s.index = s.index.tz_convert('Europe/Amsterdam').tz_localize(None); s = s[~s.index.duplicated()]
    return s.reindex(pd.date_range(f'{jaar}-01-01', periods=35040, freq='15min')).interpolate(limit_direction='both').values

def temperatuur(K, jaar):  # meting aan het eind van het uur, rechte lijnen ertussen
    s = pd.Series(K['T'].values, index=K.index + pd.Timedelta('1h')).resample('15min').interpolate(); return lokaal(s[f'{jaar - 1}-12-30':f'{jaar + 1}-01-02'], jaar)

def zon(K, jaar):  # kW per kWp, zonder systeemverlies
    ix = pd.date_range(f'{jaar - 1}-12-31 23:00', f'{jaar}-12-31 23:00', freq='15min', tz='UTC', inclusive='left'); m = ix + pd.Timedelta('7.5min'); uur = ix.floor('h')
    z = pvlib.solarposition.get_solarposition(m, LAT, LON); helder = pvlib.location.Location(LAT, LON).get_clearsky(m, model='haurwitz')['ghi'].values
    gem = pd.Series(helder, index=ix).groupby(uur).transform('mean').values; h = K.Q.reindex(uur).values.astype(float) * 1e4 / 3600
    g = np.where(gem > 5, h * helder / np.maximum(gem, 1), h); e = pvlib.irradiance.erbs(g, z['zenith'].values, m); dni, dhi = np.asarray(e['dni']), np.asarray(e['dhi'])
    T = np.interp(np.arange(len(ix)) / 4, np.arange(len(ix) // 4) + .5, K['T'].reindex(ix[::4]).values.astype(float)); P = 0
    for hoek, richting, deel in MIX:
        i = pvlib.irradiance.get_total_irradiance(hoek, richting, z['apparent_zenith'].values, z['azimuth'].values, dni, g, dhi, dni_extra=pvlib.irradiance.get_extra_radiation(m).values, model='haydavies')
        i = np.nan_to_num(np.asarray(i['poa_global'])).clip(0); P = P + deel * i / 1000 * (1 - .004 * (T + .03 * i - 25))
    return lokaal(pd.Series(P, index=ix), jaar)

def dagen():  # voor elke dag van 2025 de dag van 2024
    n = lambda j, f: (dt.date(j, *f) - dt.date(j, 1, 1)).days; oud, nieuw = ([n(j, f) for f in FEEST[j]] for j in (2024, 2025)); uit = []
    for d in range(365):
        if d in nieuw: uit.append(oud[nieuw.index(d)]); continue
        s = d + 2
        if s > 364: s -= 7
        if s in oud: s += 7 if s + 7 <= 364 and s + 7 not in oud else -7
        uit.append(s)
    return uit

if __name__ == '__main__':
    r = list(csv.reader(l for l in open(os.path.join(D, 'bron_2024.csv')) if l[0] != '#')); h, X = r[0], np.array(r[1:], float); M = dagen(); K = knmi(sys.argv[1])
    bron = {k: X[:, i].reshape(365, 96)[M].ravel() for i, k in enumerate(h) if k in SCHUIF}
    uit = {'woon': woonprofiel.nedu(sys.argv[2], J, FEEST[J])}
    for k in SCHUIF: uit[k] = bron[k] if k == 'prijs' else bron[k] / bron[k].mean()
    z = zon(K, J); uit['zon'] = z / z.mean(); uit['temp'] = temperatuur(K, J)
    with open(os.path.join(D, 'profielen_2025.csv'), 'w') as f:
        f.write('# Kwartierprofielen 2025 (1 jan 00:00 t/m 31 dec 23:45, lokale tijd met zomertijd), gemaakt met tools/jaarreeksen.py. Gemiddelde = 1; temp in graden C; prijs in EUR/MWh\n'
                '# woon: NEDU/MFFBAS 2025 (E1A-E1C zonder teruglevering); zon en temp: KNMI De Bilt 2025; prijs: day-ahead 2024 op de weekdagen van 2025; overige: LIEV WP4, op de weekdagen van 2025\n')
        f.write(','.join(uit) + '\n'); f.writelines(','.join('%.5g' % uit[k][q] for k in uit) + '\n' for q in range(35040))
    p = os.path.join(D, 'spreiding.bin'); s = np.fromfile(sys.argv[3] if len(sys.argv) > 3 else p, '<u2')
    if len(sys.argv) > 3: s.reshape(-1, 365, 96)[:, M].tofile(p)
    T = uit['temp'].reshape(365, 96).mean(1); print('koudste weken vanaf maandag (dagnummer, graden):', sorted((round(T[d:d + 7].mean(), 1), d) for d in range(5, 358, 7))[:3])
