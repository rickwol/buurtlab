"""Maakt profielen/laadpatroon.json: aankomstkansen voor de losse laadsessies, afgeleid uit de LIEV WP4-profielen per laadplek.
De profielen thuis_regulier, publiek_regulier en werk_regulier (ElaadNL via LIEV WP4) staan op de kalender van 2025 in UTC. Ze bestaan
uit een typische week maal een seizoensfactor. Dit script zet ze om naar lokale tijd en zoekt per kwartier van de week (672) de
aankomstkans waarbij ongestuurd laden dat weekpatroon oplevert (Richardson-Lucy). Energie en vermogen per sessie zijn die van sessions() in app.js.
Het profiel voor thuis is grillig: op donderdag valt 13% van de aankomsten in een kwartier. Dat wijst op een kleine groep auto's. De aankomstkansen
voor thuis zijn daarom gemiddeld over de vijf werkdagen en over de twee weekenddagen, en uitgesmeerd met een normale verdeling met een
standaardafwijking van een half uur. Met die breedte voorspellen de andere dagen een werkdag of weekenddag het best (breedte()).
Gebruik: python3 tools/laadpatroon.py  (vanuit de repo-map; numpy en pandas nodig)"""
import json,numpy as np,pandas as pd
d=pd.read_csv('profielen/profielen_2024.csv',comment='#')
t=pd.date_range('2025-01-01',periods=len(d),freq='15min',tz='UTC').tz_convert('Europe/Amsterdam')
wk=np.asarray(t.dayofweek*96+t.hour*4+t.minute//15);G=np.random.default_rng(1);N=200000
def kern(E,kw):  # gemiddeld laadvermogen per kwartier na aankomst, som 1
    q=E/(kw*.25);k=np.array([np.clip(q-i,0,1).dot(kw) for i in range(96)]);return k/k.sum()
u=.5+G.random(N);x=G.random(N)
K={'thuis':kern(3500/(365*.42)*u,np.full(N,11.)),'werk':kern(4000/(365*.43)*u,np.full(N,11.)),
   'straat':kern(19*np.minimum(4,.2-.8*np.log(1-G.random(N))),np.where(x<.2,3.7,np.where(x<.3,7.4,11.)))}
GLAD={'thuis':2}  # standaardafwijking in kwartieren; openbaar en werk blijven zoals in LIEV
def smeer(w,sd): x=np.arange(-48,48);k=np.exp(-x*x/(2*sd*sd));return np.maximum(np.fft.irfft(np.fft.rfft(w)*np.fft.rfft(np.roll(k/k.sum(),-48)),96),0)
SOORT=(range(5),range(5,7))  # werkdagen, weekend
def glad(a,sd):
    a=a.reshape(7,96);u=np.empty((7,96))
    for g in SOORT: u[list(g)]=smeer(a[list(g)].mean(0),sd)
    return (u/u.sum()).ravel()
def breedte(a):  # elke dag voorspeld uit de andere dagen van dezelfde soort: de breedte met de hoogste gemiddelde log-kans
    a=a.reshape(7,96)/a.reshape(7,96).sum(1,keepdims=True);s={}
    for sd in (1,2,3,4,5,6,8,12):
        s[sd]=0
        for g in SOORT:
            for d in g: p=smeer(np.mean([a[q] for q in g if q!=d],0),sd)+1e-5;s[sd]+=(a[d]*np.log(p/p.sum()*96)).sum()/7
    return max(s,key=s.get)
uit={'bron':'LIEV WP4 (ElaadNL), typische week in lokale tijd; a = aankomstkans per kwartier van de week vanaf maandag 0:00, som 10000 x 7; s = seizoensfactor per maand; thuis: werkdagen en weekend gemiddeld en een half uur uitgesmeerd'}
for p,c in (('thuis','thuis_regulier'),('straat','publiek_regulier'),('werk','werk_regulier')):
    v=d[c].values;m=np.asarray(t.month);s=np.array([v[m==i].mean() for i in range(1,13)]);v=v/s[m-1]
    L=np.bincount(wk,v,672)/np.bincount(wk,minlength=672);L/=L.sum();k=np.r_[K[p],np.zeros(576)];F=np.fft.rfft(k);a=np.full(672,1/672)
    for _ in range(3000):
        r=L/np.maximum(np.fft.irfft(np.fft.rfft(a)*F,672),1e-9);a=a*np.fft.irfft(np.fft.rfft(r)*np.conj(F),672);a=np.maximum(a,0);a/=a.sum()
    y=np.fft.irfft(np.fft.rfft(a)*F,672);print(p,'correlatie weekpatroon',np.corrcoef(y,L)[0,1].round(3),'dagen',(a.reshape(7,96).sum(1)*7).round(2))
    if p in GLAD: print('  beste breedte',breedte(a),'kwartieren; gebruikt',GLAD[p]);a=glad(a,GLAD[p])
    uit[p]={'a':[int(round(z*70000)) for z in a],'s':[round(float(z),3) for z in s/s.mean()],'w':[round(float(z*672),3) for z in L]}
f={k:({q:w for q,w in v.items() if q!='w'} if isinstance(v,dict) else v) for k,v in uit.items()}
json.dump(f,open('profielen/laadpatroon.json','w'),separators=(',',':'));json.dump({k:uit[k]['w'] for k in('thuis','straat','werk')},open('verantwoording/bron/liev_week.json','w'))
