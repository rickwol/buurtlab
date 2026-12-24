"""Eenmalig gebruikt op 24-12-2026: zet de reeksen in profielen_2024.csv om naar lokale tijd (met zomertijd).
De bronreeksen stonden op verschillende klokken:
- UTC:       zon, kantoor, onderwijs, logies, industrie, sport en de temperatuur
- wintertijd (CET, het hele jaar): woon, winkel, ev_normaal, ev_netbewust, ev_pooling
- lokale tijd: ev_v2g en prijs (niet aangepast)
Bepaald door de vorm te vergelijken met gemeten buurtprofielen van de netbeheerders en de standaardprofielen van NEDU; voor de
laadprofielen met het begin van het netbewuste venster. Bij logies en industrie is de aanwijzing minder sterk dan bij de andere.
Het uur dat op 31 maart ontbreekt krijgt de waarden van het uur erna; op 27 oktober vervalt een van de twee dubbele uren.
De kolommen thuis_*, publiek_* en werk_* gebruikt de app niet; die staan nog op de kalender van 2025 in UTC.
Gebruik: python3 profielen/naar_lokaal.py oud.csv nieuw.csv, daarna python3 profielen/maak_bin.py. Niet nog een keer draaien op het nieuwe bestand."""
import csv,sys
UTC=['zon','kantoor','onderwijs','logies','industrie','sport','temp'];CET=['woon','winkel','ev_normaal','ev_netbewust','ev_pooling']
Q=35040;ZOMER=(90*96+12,300*96+12) # 31 maart 03:00 tot 27 oktober 03:00
MERK='# Tijd: lokale tijd met zomertijd, omgezet met naar_lokaal.py\n'
def main(inn,uit):
    L=open(inn).readlines()
    if any('naar_lokaal' in l for l in L): sys.exit('Dit bestand is al omgezet.')
    kop=[l for l in L if l.startswith('#')];r=list(csv.reader(l for l in L if not l.startswith('#')));h,d=r[0],r[1:];assert len(d)==Q
    K={k:[x[i] for x in d] for i,k in enumerate(h)}
    for k in UTC+CET:
        v=K[k];n=[]
        for q in range(Q):
            j=q-(4 if k in UTC else 0)-(4 if ZOMER[0]<=q<ZOMER[1] else 0)
            n.append(v[j if j>=0 else 0 if k=='temp' else j+7*96]) # eerste uur van het jaar: zelfde weekdag een week later
        if k!='temp':
            g=sum(map(float,n))/Q;n=['%.4g'%(float(x)/g) for x in n]
        K[k]=n
    with open(uit,'w') as f:
        f.writelines(kop);f.write(MERK);f.write(','.join(h)+'\n')
        for q in range(Q): f.write(','.join(K[k][q] for k in h)+'\n')
main(*sys.argv[1:3])
