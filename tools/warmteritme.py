#!/usr/bin/env python3
"""Dagritme van warmtepompen: jaarpiek van groepen woningen in het model naast gemeten woningen met een warmtepomp.

  python3 tools/warmteritme.py --heapo heapo_data.zip

Bron: HEAPO (ETH Zürich, CC BY 4.0), kwartiermetingen van Zwitserse woningen met een warmtepomp, https://zenodo.org/records/15056919 (458 MB).
Alleen woningen met een volledig jaar: juli 2022 tot en met juni 2023, met op de koudste dagen ongeveer -8 graden.

- Bij een deel van de woningen heeft de warmtepomp een eigen meter. Daaruit volgt welk deel van het stroomverbruik van de warmtepomp is.
- Bij de andere is alleen het totaal gemeten. Uit die woningen worden steeds groepen getrokken; de jaarpiek van de groep is het hoogste kwartier.
- Het model krijgt hetzelfde jaarverbruik en dezelfde temperatuur, en rekent net als app.js: huishoudprofiel (NEDU) + warmtepomp (label B) + toeslag voor toeval.
Uitkomst per dagritme (6-9 uur / 9-23 uur / nacht): piek in het model gedeeld door de gemeten piek. Zie de README, Gelijktijdigheid naast metingen."""
import argparse, csv, os, zipfile
from multiprocessing import Pool
import numpy as np, pandas as pd

HIER = os.path.dirname(os.path.abspath(__file__)); Q = 35040; BEGIN = pd.Timestamp('2022-07-01', tz='Europe/Zurich').tz_convert('UTC')
RITMES = {'1,25 / 1 / 0,75': (1.25, 1, .75), '1,1 / 1 / 0,95 (app.js)': (1.1, 1, .95), 'geen verschil': (1, 1, 1)}
GROEPEN = (10, 40, 100, 250, 500); SPEC, GRENS, LF, M2, TAP = 47, 15.0, 1.05, 130, 1800        # label B, zoals in app.js
DHW = np.array([.6, .3, .2, .2, .3, .8, 1.8, 2.2, 1.6, 1.1, .9, .8, .9, .8, .7, .7, .9, 1.3, 1.7, 1.7, 1.5, 1.3, 1.1, .9])


def lees(a):
    pad, i = a; z = zipfile.ZipFile(pad); k = ['kWh_received_Total', 'kWh_received_HeatPump', 'kWh_received_Other']
    d = pd.read_csv(z.open(f'heapo_data/smart_meter_data/15min/{i}.csv'), sep=';', usecols=['Timestamp'] + k, dtype={'Timestamp': str})
    q = ((pd.to_datetime(d.Timestamp.str[:19], format='%Y-%m-%d %H:%M:%S', utc=True) - BEGIN) // pd.Timedelta('15min')).values; ok = (q >= 0) & (q < Q); R = np.full((3, Q), np.nan, 'f4')
    for j, c in enumerate(k): R[j, q[ok]] = d[c].values[ok] * 4
    return R


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--heapo', required=True); ap.add_argument('--profielen', default=os.path.join(HIER, '..', 'profielen', 'profielen_2025.csv')); A = ap.parse_args(); z = zipfile.ZipFile(A.heapo)
    o = pd.read_csv(z.open('heapo_data/smart_meter_data/overview/smart_meter_data_15min_overview.csv'), sep=';')
    ids = o[(o.SMD_15min_TimeAvailable_EarliestTimestamp <= '2022-07-01 01') & (o.SMD_15min_TimeAvailable_LatestTimestamp >= '2023-06-30 21')].Household_ID
    with Pool() as p: X = np.stack(p.map(lees, [(A.heapo, i) for i in ids], chunksize=8))
    vol = np.isfinite(X).mean(2) > .97; X = np.nan_to_num(X); E = X.sum(2) / 4
    s = vol[:, 1] & vol[:, 2] & (E[:, 1] > 800) & (E[:, 1] < 16000) & (E[:, 2] > 500) & (E[:, 2] < 15000); deel = E[s, 1].sum() / E[s, 1:].sum()
    k = vol[:, 0] & (E[:, 0] > 3000) & (E[:, 0] < 25000); T, ET = X[k, 0], E[k, 0]; print(f'{s.sum()} woningen met een eigen meter voor de warmtepomp: {100 * deel:.0f}% van het verbruik; {k.sum()} woningen met een totaal, gemiddeld {ET.mean():.0f} kWh')

    t = pd.date_range(BEGIN, periods=Q, freq='15min').tz_convert('Europe/Zurich'); u = t.hour.values
    w = [pd.read_csv(z.open(n), sep=';', usecols=['Timestamp', 'Temperature_avg_hourly']) for n in z.namelist() if n.startswith('heapo_data/weather_data/hourly/') and n.endswith('.csv')]
    w = [x.set_index(pd.to_datetime(x.Timestamp.str[:19], utc=True)).Temperature_avg_hourly.reindex(pd.date_range(BEGIN, periods=Q // 4, freq='h')).values for x in w]; temp = np.repeat(np.nanmean(w, 0), 4)
    # huishoudprofiel op deze kalender: gemiddelde per maand, soort dag en kwartier
    r = list(csv.reader(l for l in open(A.profielen) if l[0] != '#')); woon = np.array([float(x[r[0].index('woon')]) for x in r[1:]]); j = pd.date_range('2025-01-01', periods=Q, freq='15min')
    sleutel = lambda t: pd.MultiIndex.from_arrays([t.month, np.clip(t.dayofweek - 4, 0, 2), t.hour * 4 + t.minute // 15]); b = pd.Series(woon).groupby(sleutel(j)).mean().reindex(sleutel(t)).to_numpy(copy=True); b /= b.mean()

    def warmtepomp(o, d, n):
        h = np.maximum(0, GRENS - temp) * np.select([(u >= 6) & (u < 9), (u >= 9) & (u < 23)], [o, d], n); p = h / h.sum() * SPEC * M2 / np.clip((3.1 + .09 * temp) * LF, 1.5, 5.2) + DHW[u] / DHW[u].sum() * TAP / 2.6; return p / p.sum() * 4
    toeval = lambda V: max(0, .055 * V ** .5 - .0000318 * V); g = np.random.default_rng(4); P = {n: warmtepomp(*r) for n, r in RITMES.items()}
    print('woningen  gemeten kW per woning  ' + '  '.join(RITMES))
    for n in GROEPEN:
        i = [g.choice(len(T), n, replace=False) for _ in range(60)]; piek, V = np.mean([T[x].sum(0).max() for x in i]), np.mean([ET[x].sum() for x in i])
        print(f'{n:8d}  {piek / n:22.2f}  ' + '  '.join(f'{((b * V * (1 - deel) / 8760 + p * V * deel).max() + toeval(V)) / piek:{len(m)}.2f}' for m, p in P.items()))


if __name__ == '__main__': main()
