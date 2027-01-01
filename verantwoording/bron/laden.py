# Maakt laden.json, de gegevens van figuur 4 en 5: de app zelf rekent groepen laadpunten door, ongestuurd.
# Start in de hoofdmap een server (python3 -m http.server 8000) en draai hier: python3 laden.py http://127.0.0.1:8000/ (playwright nodig)
import asyncio,json,sys
import numpy as np
from playwright.async_api import async_playwright
SOORT={'thuis':['rij',2835],'straat':['laadplein',7975],'werk':['kantoor',4000]} # gebouw en kWh per laadpunt per jaar, zoals in de app
NS=[1,2,5,10,20,50,100,250];TREK=12
# N laadpunten in blokken van tien; een andere z geeft andere sessies. Uitkomst: laadvermogen per kwartier (kW)
JS="""([k,type,kwh,N,z])=>{const objs=[];for(let n=N,i=0;n>0;n-=10,i++)objs.push({id:1+z*1000+i,type,i:i%20,j:i/20|0,name:'',aantal:1,m2:100,func:'kantoor',gebruik:k,label:'C',verw:'gas',pv:0,lp:Math.min(10,n),lpkw:11,lpo:k,evkwh:kwh});
 __buurtlab.setState({v:2,n:24,trafo:630,strat:'ongestuurd',nbkw:4,objs});return Array.from(__buurtlab.R.ev)}"""
async def maak(pg):
  async def reeks(k,N,z): return np.array(await pg.evaluate(JS,[k,*SOORT[k],N,z]))
  D={'pk':{},'dag':{}};W=json.load(open('liev_week.json'))
  for k,(_,kwh) in SOORT.items():
    D['pk'][k]=[[N,round(float(np.mean([(await reeks(k,N,z)).max() for z in range(TREK)])/N),3)] for N in NS]
    a=(await reeks(k,600,50)).reshape(365,96)/(600*kwh/8760);wd=(np.arange(365)+2)%7 # 1 januari 2025 is een woensdag
    D['dag'][k]=[[round(float(x),4) for x in a[m].mean(0)] for m in(wd<5,wd>4)]
    uur=lambda x:np.asarray(x).reshape(-1,4).mean(1);v=np.array(W[k]).reshape(7,96)
    print(k,'correlatie met LIEV per uur, werkdag en weekend:',*[round(np.corrcoef(uur(D['dag'][k][i]),uur(v[z].mean(0)))[0,1],3) for i,z in enumerate((slice(0,5),slice(5,7)))],D['pk'][k])
  json.dump(D,open('laden.json','w'))
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch();pg=await b.new_page();await pg.goto(sys.argv[1]);await pg.wait_for_function("!document.getElementById('loading')");await maak(pg);await b.close()
if __name__=='__main__': asyncio.run(main())
