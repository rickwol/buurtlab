"""Maakt profielen/klantmodel.bin en .json: per functie de verwachting en de spreiding van losse klanten, per kwartier van 2024.

Tweede rekenwijze voor het basisverbruik, naar ANDES (Alliander) en Gaia (Phase to Phase): elke klant krijgt zijn jaarverbruik
maal een profiel uit een verzameling van dezelfde soort klanten. In plaats van te trekken bewaren we het gemiddelde en de variantie.

Bronnen (niet in de repo):
- Zonnedael, slimme meter dataset 2013 - Levering (Liander, open data): kwartierwaarden van huishoudens.
- GLASS v1.1 (TU Delft en Alliander, doi 10.4121/b18de4df-0f67-4a6f-aa84-6634cdd63991, CDLA-Permissive-2.0): nagemaakte kwartierprofielen
  van zakelijke klanten met een aansluiting van 60 tot 160 kW, geleerd van meters van Liander. Wordt van Hugging Face gelezen.

Gebruik: python3 tools/klantmodel.py "Zonnedael - slimme meter dataset - 2013 - Levering.csv" [map voor tussenbestanden]
Nodig: numpy, pandas, pyarrow, fsspec, aiohttp"""
import json,os,sys
import numpy as np,pandas as pd
Q=35040;DAGEN=np.array([31,29,31,30,31,30,31,31,30,31,30,31]);START=np.r_[0,np.cumsum(DAGEN)]
URL='https://huggingface.co/datasets/OpenSynth/tud-glass/resolve/main/GLASS_v1.1.parquet'
# functie in de app -> branches in GLASS (SBI-secties)
FUNCTIES={'winkel':['008'],'kantoor':['011','012','014','015','016','018'],'onderwijs':['017'],'logies':['010'],'sport':['010','019'],'industrie':['004','007','008','009']}
NIVEAUS=(2,3) # de twee hoogste verbruiksniveaus; de laagste zijn bedrijven met een zware aansluiting en weinig verbruik
TREK=60       # trekkingen per maand en niveau

def huishoudens(pad):
    """64 huishoudens met vrijwel volledige metingen. 1 jan 2013 is een dinsdag: dag d van 2024 krijgt dag d-1 van 2013, rondlopend over 52 weken.
    Elke reeks doet ook mee met 1 tot 3 weken verschuiving, zodat één toevallige avond niet in het gemiddelde blijft staan."""
    D=pd.read_csv(pad,sep=';',decimal=',',low_memory=False);t=pd.to_datetime(D.iloc[:,0],dayfirst=True,errors='coerce');X=D[D.columns[2:]].apply(pd.to_numeric,errors='coerce')
    X=X[t.notna()].copy();X.index=t[t.notna()];X=X[~X.index.duplicated()].reindex(pd.date_range('2013-01-01',periods=364*96,freq='15min')).values/1000*4
    X=np.nan_to_num(X[:,np.isfinite(X).mean(0)>.98]);V=X.mean(0)*8760;k=(V>500)&(V<12000);X=(X[:,k]/V[k]).reshape(364,96,-1);print('huishoudens',X.shape[2],'gemiddeld',round(V[k].mean()),'kWh')
    d=np.arange(365)-1;Y=np.stack([X[(d+7*w)%364].reshape(Q,-1) for w in range(-3,4)],2).reshape(Q,-1);return Y.mean(1),Y.var(1)

def branche(c,cache):
    """Jaarreeksen [niveau, trekking, kwartier] in kW per kWh per jaar: twaalf maandtrekkingen achter elkaar."""
    pad=os.path.join(cache,c+'.npy')
    if os.path.exists(pad):return np.load(pad)
    import fsspec,pyarrow.parquet as pq
    P=pq.ParquetFile(fsspec.open(URL,block_size=4*2**20,cache_type='readahead').open());n=P.metadata;K=['%02d:%02d:00'%(h,m) for h in range(24) for m in(0,15,30,45)]
    kol={n.schema.column(i).name:i for i in range(n.num_columns)};Y=np.full((4,TREK,366,96),np.nan,np.float32)
    for g in range(n.num_row_groups):
        s=[n.row_group(g).column(kol[k]).statistics for k in('scenario','category','date')]
        if s[0].min!='consumption_only' or not s[1].min<=c<=s[1].max or(s[1].min==s[1].max and s[2].max<'2024'):continue
        T=P.read_row_group(g,columns=['scenario','category','date','level_id','sample_id']+K);dt=np.array(T['date'].to_pylist())
        m=(np.array(T['scenario'].to_pylist())=='consumption_only')&(np.array(T['category'].to_pylist())==c)&(dt>='2024')&(T['sample_id'].to_numpy()<TREK)
        if m.any():
            dag=np.array([START[int(x[5:7])-1]+int(x[8:10])-1 for x in dt[m]]);Y[T['level_id'].to_numpy()[m],T['sample_id'].to_numpy()[m],dag]=np.stack([T[k].to_numpy()[m] for k in K],1)
    assert not np.isnan(Y).any(),c
    Y=Y[:,:,:365].reshape(4,TREK,Q);Y/=Y.sum(2,keepdims=True)/4;np.save(pad,Y);print('branche',c,flush=True);return Y

if __name__=='__main__':
    cache=sys.argv[2] if len(sys.argv)>2 else 'glass';os.makedirs(cache,exist_ok=True);uit={'woon':huishoudens(sys.argv[1])}
    for f,B in FUNCTIES.items():
        X=np.concatenate([branche(c,cache)[list(NIVEAUS)].reshape(-1,Q) for c in B]);uit[f]=(X.mean(0),X.var(0))
    d=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','profielen');kol=[];buf=b''
    for f,(m,v) in uit.items():
        for s,a in(('m',m*8760),('s',np.sqrt(v)*8760)): # gemiddeld 1, net als profielen_2024
            lo,hi=float(a.min()),float(a.max());kol.append({'n':f,'s':s,'lo':round(lo,6),'hi':round(hi,6)});buf+=np.round((a-kol[-1]['lo'])/(kol[-1]['hi']-kol[-1]['lo'])*65535).clip(0,65535).astype('<u2').tobytes()
        print(f.ljust(10),'piek van de verwachting %.3f, van de spreiding %.3f kW per 1000 kWh'%(m.max()*1000,np.sqrt(v).max()*1000))
    open(os.path.join(d,'klantmodel.bin'),'wb').write(buf);json.dump({'q':Q,'cols':kol},open(os.path.join(d,'klantmodel.json'),'w'));print(len(buf),'bytes')
