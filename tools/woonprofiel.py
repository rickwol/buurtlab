"""Maakt het woonprofiel uit de standaardprofielen elektriciteit van NEDU (nu MFFBAS), voor woningen zonder teruglevering. Aangeroepen door tools/jaarreeksen.py.

Het profiel is het gewogen gemiddelde van E1A, E1B en E1C (aansluitingen tot 3x25 A), type AZI (zonder invoeding), richting afname.
- Gewicht: aantal aansluitingen maal gemiddelde jaarafname in 2024 (Jaarverslag profielallocatie elektriciteit 2024).
- E1B en E1C zijn per tariefperiode genormeerd. Ze worden samengevoegd met de tarieffactoren op basis van de volumes in 2024
  (verslag profielen elektriciteit 2026): normaaltarief op werkdagen 7-23 uur (E1B) of 7-21 uur (E1C), feestdagen als zondag.
- Tijd: lokale tijd. Het uur dat in maart ontbreekt wordt ingevuld, het dubbele uur in oktober gemiddeld.

Woningen met zonnepanelen krijgen hetzelfde profiel, over hun verbruik van het net plus de zonnestroom die ze zelf gebruiken (ZELF in app.js).
Dat past bij de profielen voor woningen met teruglevering: per kWh van het net liggen die 's avonds en 's nachts in de winter 1,4 keer zo hoog."""
import csv, datetime as dt
import numpy as np
SOORT = {'E1A': (617, 2863, None, None), 'E1B': (3459, 2353, .536, 23), 'E1C': (1083, 2627, .468, 21)}  # aansluitingen x1000, kWh per jaar, tarieffactor, einde normaaltarief

def nedu(pad, jaar, feest):
    r = list(csv.reader(open(pad, encoding='latin-1'), delimiter=';'))
    code = next(x for x in r if x[2] == 'Categoriecode'); soort = next(x for x in r if x[2] == 'Type'); richting = next(x for x in r if x[2] == 'Richting')
    d = [x for x in r if ':' in x[1]]; T = [dt.datetime.strptime(x[1], '%Y-%m-%d %H:%M') for x in d]  # kolom B: begin van het kwartier, kloktijd
    werk = np.array([t.weekday() < 5 and (t.month, t.day) not in feest for t in T]); uur = np.array([t.hour for t in T]); som = 0
    for s, (n, kwh, tf, eind) in SOORT.items():
        i = next(i for i in range(3, len(code)) if (code[i], soort[i], richting[i]) == (s, 'AZI', 'A')); a = np.array([float(x[i]) for x in d])
        if tf:
            hoog = werk & (uur >= 7) & (uur < eind); a = np.where(hoog, a / a[hoog].sum() * tf, a / a[~hoog].sum() * (1 - tf))
        som = som + n * kwh * a / a.sum()
    G = np.zeros((366, 96)); N = np.zeros((366, 96))
    for t, v in zip(T, som):
        k = (t.date() - dt.date(jaar, 1, 1)).days, t.hour * 4 + t.minute // 15; G[k] += v; N[k] += 1
    G = np.where(N > 0, G / np.maximum(N, 1), np.nan)
    for dag in G[:365]:
        m = np.isnan(dag)
        if m.any(): dag[m] = np.interp(np.where(m)[0], np.where(~m)[0], dag[~m])
    p = G[:365].ravel(); return p / p.mean()
