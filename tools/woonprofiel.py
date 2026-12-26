"""Zet het woonprofiel (kolom 'woon') in profielen/profielen_2024.csv: de standaardprofielen 2024 van NEDU (nu MFFBAS), voor woningen zonder teruglevering.

Het profiel is het gewogen gemiddelde van E1A, E1B en E1C (aansluitingen tot 3x25 A), type AZI (zonder invoeding), richting afname.
- Gewicht: aantal aansluitingen maal gemiddelde jaarafname in 2024 (Jaarverslag profielallocatie elektriciteit 2024).
- E1B en E1C zijn per tariefperiode genormeerd. Ze worden samengevoegd met de tarieffactoren op basis van de volumes in 2024
  (verslag profielen elektriciteit 2026): normaaltarief op werkdagen 7-23 uur (E1B) of 7-21 uur (E1C), feestdagen als zondag.
- Tijd: lokale tijd. Het uur dat op 31 maart ontbreekt wordt ingevuld, het dubbele uur op 27 oktober gemiddeld. Dagen: 1 jan t/m 30 dec.

Woningen met zonnepanelen krijgen hetzelfde profiel, over hun verbruik van het net plus de zonnestroom die ze zelf gebruiken (ZELF in app.js).
Dat past bij de profielen voor woningen met teruglevering: per kWh van het net liggen die 's avonds en 's nachts in de winter 1,4 keer zo hoog.

Het woonprofiel uit LIEV WP4 staat ernaast als 'woon_liev', voor de vergelijking met metingen. Draai daarna python3 profielen/maak_bin.py.
Gebruik: python3 tools/woonprofiel.py "Standaardprofielen elektriciteit 2024 versie 1.10.csv"   (van energiedatawijzer.nl)"""
import csv, datetime as dt, os, sys
import numpy as np
SOORT = {'E1A': (617, 2863, None, None), 'E1B': (3459, 2353, .536, 23), 'E1C': (1083, 2627, .468, 21)}  # aansluitingen x1000, kWh per jaar, tarieffactor, einde normaaltarief
FEEST = {(1, 1), (4, 1), (4, 27), (5, 9), (5, 20), (12, 25), (12, 26)}
DOEL = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'profielen', 'profielen_2024.csv')

def nedu(pad):
    r = list(csv.reader(open(pad, encoding='latin-1'), delimiter=';'))
    code = next(x for x in r if x[2] == 'Categoriecode'); soort = next(x for x in r if x[2] == 'Type'); richting = next(x for x in r if x[2] == 'Richting')
    d = [x for x in r if ':' in x[1]]; T = [dt.datetime.strptime(x[1], '%Y-%m-%d %H:%M') for x in d]  # kolom B: begin van het kwartier, kloktijd
    werk = np.array([t.weekday() < 5 and (t.month, t.day) not in FEEST for t in T]); uur = np.array([t.hour for t in T]); som = 0
    for s, (n, kwh, tf, eind) in SOORT.items():
        i = next(i for i in range(3, len(code)) if (code[i], soort[i], richting[i]) == (s, 'AZI', 'A')); a = np.array([float(x[i]) for x in d])
        if tf:
            hoog = werk & (uur >= 7) & (uur < eind); a = np.where(hoog, a / a[hoog].sum() * tf, a / a[~hoog].sum() * (1 - tf))
        som = som + n * kwh * a / a.sum()
    G = np.zeros((366, 96)); N = np.zeros((366, 96))
    for t, v in zip(T, som):
        k = (t.date() - dt.date(2024, 1, 1)).days, t.hour * 4 + t.minute // 15; G[k] += v; N[k] += 1
    G = np.where(N > 0, G / np.maximum(N, 1), np.nan)
    for dag in G:
        m = np.isnan(dag)
        if m.any(): dag[m] = np.interp(np.where(m)[0], np.where(~m)[0], dag[~m])
    p = G[:365].ravel(); return p / p.mean()

if __name__ == '__main__':
    p = nedu(sys.argv[1]); L = open(DOEL).readlines(); kop = [x for x in L if x.startswith('#')]; r = list(csv.reader(x for x in L if not x.startswith('#'))); h, d = r[0], r[1:]
    assert len(d) == len(p) == 35040
    i = h.index('woon')
    if 'woon_liev' not in h:
        h.append('woon_liev'); d = [x + [x[i]] for x in d]; kop.append('# woon: NEDU/MFFBAS standaardprofielen 2024 v1.10, E1A-E1C zonder teruglevering (tools/woonprofiel.py); woon_liev: het woonprofiel uit LIEV WP4, niet in gebruik, alleen voor de vergelijking met metingen\n')
    for x, v in zip(d, p): x[i] = '%.4g' % v
    with open(DOEL, 'w') as f:
        f.writelines(kop); f.write(','.join(h) + '\n'); f.writelines(','.join(x) + '\n' for x in d)
    q = int(p.argmax()); print('hoogste kwartier %.3f x gemiddelde, dag %d kwartier %d' % (p.max(), q // 96, q % 96))
