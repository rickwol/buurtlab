"""Zet profielen_2024.csv om naar een compact binair bestand voor de app.
Per kolom 35.040 waarden als uint16, lineair gekwantiseerd tussen min en max (fout < 0,002% van het bereik).
Gebruik: python3 profielen/maak_bin.py  (vanuit de repo-map)"""
import csv,json,struct,os
KOLOMMEN=['woon','winkel','kantoor','onderwijs','logies','industrie','sport','zon','ev_normaal','ev_netbewust','ev_pooling','ev_v2g','temp','prijs']
d=os.path.dirname(os.path.abspath(__file__))
rows=[r for r in csv.reader(l for l in open(os.path.join(d,'profielen_2024.csv')) if not l.startswith('#'))]
hdr=rows[0];data=rows[1:];meta=[];buf=bytearray()
for k in KOLOMMEN:
    v=[float(r[hdr.index(k)]) for r in data];lo,hi=min(v),max(v);sp=(hi-lo) or 1
    meta.append({'n':k,'lo':lo,'hi':hi});buf+=struct.pack('<%dH'%len(v),*[round((x-lo)/sp*65535) for x in v])
open(os.path.join(d,'profielen_2024.bin'),'wb').write(buf)
json.dump({'q':len(data),'cols':meta},open(os.path.join(d,'profielen_2024.json'),'w'))
print(len(data),'kwartieren,',len(KOLOMMEN),'kolommen,',len(buf),'bytes')
