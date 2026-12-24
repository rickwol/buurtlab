import pandas as pd,numpy as np,matplotlib as mpl
mpl.use('Agg');import matplotlib.pyplot as plt
from matplotlib import font_manager as fm
fm.fontManager.addfont('/usr/share/fonts/truetype/google-fonts/ofl/opensans/OpenSans[wdth,wght].ttf')
plt.rcParams.update({'font.family':'Open Sans','font.size':9,'axes.spines.top':False,'axes.spines.right':False,'axes.edgecolor':'#8a8798','axes.labelcolor':'#1e145c','xtick.color':'#55556a','ytick.color':'#55556a','axes.titlesize':10,'axes.titleweight':'bold','axes.titlecolor':'#25167A','legend.frameon':False,'figure.dpi':200,'savefig.bbox':'tight'})
DARK,PUR,PINK,GREY,TEAL,ORA='#25167A','#351FB7','#F35279','#8a8798','#1b9aaa','#EF741D'
from matplotlib.ticker import FuncFormatter
CF=FuncFormatter(lambda v,p:('%g'%round(v,2)).replace('.',','))
_sf=plt.Figure.savefig
def _save(self,*a,**k):
  for ax in self.axes:
    yl=[t.get_text() for t in ax.get_yticklabels()]
    if not any(any(ch.isalpha() for ch in x) for x in yl): ax.yaxis.set_major_formatter(CF)
    if ax.get_xscale()!='log' and not ax.get_xticklabels()[0].get_text().isalpha(): ax.xaxis.set_major_formatter(CF)
  return _sf(self,*a,**k)
plt.Figure.savefig=_save
d=pd.read_csv('../../profielen/profielen_2024.csv',comment='#')
Q=len(d);day=np.arange(Q)//96;dow=day%7;t=np.arange(96)/4
win=(day<59)|(day>=334);zom=(day>=152)&(day<244)
def shape(c,mask):return d[c].values.reshape(-1,96)[mask.reshape(-1,96)[:,0]].mean(0)
wk=(dow<5)
# F1 dagprofielen per functie
fig,ax=plt.subplots(1,2,figsize=(7.2,2.6),sharey=True)
for a,(m,tt) in zip(ax,[(win&wk,'Werkdag, winter (dec–feb)'),(zom&wk,'Werkdag, zomer (jun–aug)')]):
  for c,col,l in [('woon',PUR,'Wonen'),('kantoor',PINK,'Kantoor/zorg'),('winkel',ORA,'Winkel'),('onderwijs',TEAL,'Onderwijs'),('industrie',GREY,'Industrie')]:
    a.plot(t,shape(c,m),color=col,lw=1.6,label=l)
  a.set_title(tt,loc='left');a.set_xticks([0,6,12,18,24]);a.set_xlabel('uur van de dag')
ax[0].set_ylabel('vermogen / jaargemiddelde (–)');ax[1].legend(fontsize=8,loc='upper right',ncol=1)
fig.savefig('fig/f1_functies.png');plt.close()
# F2 temperatuur + COP
T=d.temp.values
fig,ax=plt.subplots(1,2,figsize=(7.2,2.5),gridspec_kw={'width_ratios':[1.5,1]})
dm=T.reshape(-1,96).mean(1);ax[0].plot(np.arange(365),dm,color=PUR,lw=1);ax[0].axhline(15.5,color=PINK,lw=1,ls='--');ax[0].text(5,17.6,'stookgrens 15,5 °C',color=PINK,fontsize=8)
ax[0].set_title('Daggemiddelde temperatuur De Bilt, 2024',loc='left');ax[0].set_ylabel('°C');ax[0].set_xticks([0,91,182,274,364]);ax[0].set_xticklabels(['jan','apr','jul','okt','dec'])
tt=np.linspace(-10,20,100)
for lab,lf,col in [('A+',1.15,PUR),('C',1.0,TEAL),('E–G',.85,PINK)]:
  ax[1].plot(tt,np.clip((3.1+.09*tt)*lf,1.5,5.2),color=col,lw=1.6,label='label '+lab)
ax[1].set_title('COP lucht/water-warmtepomp',loc='left');ax[1].set_xlabel('buitentemperatuur (°C)');ax[1].legend(fontsize=8)
fig.savefig('fig/f2_temp_cop.png');plt.close()
# F3 zon: dagvorm zomer vs verwachte zonnetijd
fig,ax=plt.subplots(figsize=(7.2,2.4))
z=shape('zon',zom);ax.plot(t,z/z.max(),color=ORA,lw=1.8,label='PV-profiel in dataset (juni–aug)')
# theoretische instraling (cos zenith) Utrecht, 21 juli, lokale tijd CEST
lat=np.radians(52.09);n=202;dec=np.radians(23.44)*np.sin(2*np.pi*(284+n)/365)
H=np.radians((t-1.67-12)*15);cz=np.sin(lat)*np.sin(dec)+np.cos(lat)*np.cos(dec)*np.cos(H);cz=np.clip(cz,0,None)
ax.plot(t,cz/cz.max(),color=DARK,lw=1.4,ls='--',label='zonnestand Utrecht, lokale zomertijd')
ax.axvline(11.4,color=ORA,lw=.8,ls=':');ax.axvline(13.67,color=DARK,lw=.8,ls=':')
ax.set_xticks([0,4,8,12,16,20,24]);ax.set_xlabel('uur van de dag (lokale tijd volgens dataset)');ax.set_ylabel('genormaliseerd (–)');ax.legend(fontsize=8,loc='upper left')
ax.set_title('Zon-PV: tijdsverschuiving van ruim twee uur in de zomer',loc='left')
fig.savefig('fig/f3_pv.png');plt.close()
# F4 EV profielen
fig,ax=plt.subplots(figsize=(7.2,2.4))
for c,col,l in [('ev_normaal',PUR,'ongestuurd'),('ev_netbewust',TEAL,'netbewust'),('ev_pooling',ORA,'capaciteitspooling'),('ev_v2g',PINK,'V2G')]:
  ax.plot(t,d[c].values.reshape(-1,96).mean(0),color=col,lw=1.6,label=l)
ax.axhline(0,color=GREY,lw=.6);ax.set_xticks([0,4,8,12,16,20,24]);ax.set_xlabel('uur van de dag');ax.set_ylabel('vermogen / jaargemiddelde (–)');ax.legend(fontsize=8,ncol=4,loc='lower center',bbox_to_anchor=(.5,1.02));ax.set_title('',loc='left')
fig.savefig('fig/f4_ev.png');plt.close()
# F5 gelijktijdigheid en F7 dagpatronen: uitkomsten van de app zelf (laden.json)
import json
D=json.load(open('laden.json'));Ns=[n for n,_ in D['pk']['straat']]
fig,ax=plt.subplots(1,2,figsize=(7.2,2.7),sharey=True)
for a,(k,kwh,tt) in zip(ax,[('straat',7975,'Openbaar (7.975 kWh per laadpunt)'),('thuis',3500,'Thuis (3.500 kWh per laadpunt)')]):
  y=[v for _,v in D['pk'][k]];a.plot(Ns,y,'o-',color=PUR,lw=1.8,ms=4,label='losse sessies');a.plot(Ns,[d.ev_normaal.max()*kwh/8760]*len(Ns),'--',color=PINK,lw=1.6,label='gemiddeld ElaadNL-profiel')
  a.set_xscale('log');a.set_xticks(Ns);a.set_xticklabels(Ns);a.minorticks_off();a.set_xlabel('aantal laadpunten');a.set_title(tt,loc='left')
  for n,v in zip(Ns,y):a.annotate(f'{v:.1f}'.replace('.',','),(n,v),textcoords='offset points',xytext=(4,5),fontsize=7,color=PUR)
ax[0].set_ylim(0,12.5);ax[0].set_ylabel('jaarpiek per laadpunt (kW)');ax[1].legend(fontsize=8)
fig.tight_layout();fig.savefig('fig/f5_gelijktijdigheid.png');plt.close()
fig,ax=plt.subplots(1,2,figsize=(7.2,2.6),sharey=True)
for j,(a,tt) in enumerate(zip(ax,['Werkdag','Weekend'])):
  for k,l,c in [('straat','Openbaar',PUR),('thuis','Thuis',PINK),('werk','Werk',TEAL),('bezoek','Bezoek (winkels)',ORA)]: a.plot(t,D['dag'][k][j],color=c,lw=1.6,label=l)
  a.set_title(tt,loc='left');a.set_xticks([0,6,12,18,24]);a.set_xlabel('uur van de dag')
ax[0].set_ylabel('vermogen / jaargemiddelde (–)');ax[1].legend(fontsize=8)
fig.savefig('fig/f7_laadpatronen.png');plt.close()
# F6 verbruik per woning naar oppervlakte
fig,ax=plt.subplots(figsize=(7.2,2.4));mm=[25,50,75,100,150,250];kk=np.array([1150,1280,1780,2130,2920,3970])
for l,f,c in [('Vrijstaand',1.38,ORA),('Rijwoning',1.09,PINK),('Appartement',1.0,PUR)]: ax.plot(mm,kk*f,color=c,lw=1.8,label=l)
ax.set_xlabel('oppervlakte (m²)');ax.set_ylabel('kWh per jaar');ax.set_ylim(0,6000);ax.set_xticks([25,50,75,100,150,200,250]);ax.legend(fontsize=8)
ax.yaxis.set_major_formatter(FuncFormatter(lambda v,p:f'{v:,.0f}'.replace(',','.')))
_sf(fig,'fig/f6_woningverbruik.png');plt.close()
