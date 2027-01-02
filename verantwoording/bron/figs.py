import pandas as pd,numpy as np,matplotlib as mpl
mpl.use('Agg');import matplotlib.pyplot as plt
from matplotlib import font_manager as fm
fm.fontManager.addfont('/usr/share/fonts/truetype/google-fonts/ofl/opensans/OpenSans[wdth,wght].ttf')
plt.rcParams.update({'font.family':'Open Sans','font.size':9,'axes.spines.top':False,'axes.spines.right':False,'axes.edgecolor':'#8a8798','axes.labelcolor':'#1e145c','xtick.color':'#55556a','ytick.color':'#55556a','axes.titlesize':10,'axes.titleweight':'bold','axes.titlecolor':'#25167A','legend.frameon':False,'figure.dpi':200,'savefig.bbox':'tight'})
DARK,PUR,PINK,GREY,TEAL,ORA='#000000','#25167A','#F35279','#7b7889','#0f8494','#D9600F'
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
d=pd.read_csv('../../profielen/profielen_2025.csv',comment='#')
Q=len(d);day=np.arange(Q)//96;dow=(day+2)%7;t=np.arange(96)/4
win=(day<59)|(day>=334);zom=(day>=152)&(day<244)
def shape(c,mask):return d[c].values.reshape(-1,96)[mask.reshape(-1,96)[:,0]].mean(0)
wk=(dow<5)
# F1 dagprofielen per functie
fig,ax=plt.subplots(1,2,figsize=(7.2,2.6),sharey=True)
for a,(m,tt) in zip(ax,[(win&wk,'Werkdag, winter (dec–feb)'),(zom&wk,'Werkdag, zomer (jun–aug)')]):
  for c,col,l in [('woon',PUR,'Wonen'),('kantoor',PINK,'Kantoor/zorg'),('winkel',ORA,'Winkel'),('onderwijs',TEAL,'Onderwijs'),('industrie',GREY,'Industrie')]:
    a.plot(t,shape(c,m),color=col,lw=1.6,label=l)
  a.set_title(tt,loc='left');a.set_xticks([0,6,12,18,24]);a.set_xlabel('uur van de dag')
ax[0].set_ylabel('vermogen / jaargemiddelde (–)');fig.legend(*ax[0].get_legend_handles_labels(),fontsize=8,loc='upper center',bbox_to_anchor=(.5,-.06),ncol=5)
fig.savefig('fig/f1_functies.png');plt.close()
# F2 temperatuur + COP
T=d.temp.values
fig,ax=plt.subplots(1,2,figsize=(7.2,2.5),gridspec_kw={'width_ratios':[1.5,1],'wspace':.42})
dm=T.reshape(-1,96).mean(1);ax[0].plot(np.arange(365),dm,color=PUR,lw=1);ax[0].axhline(15.5,color=PINK,lw=1,ls='--');ax[0].set_xlim(-5,366);ax[0].text(371,15.5,'stookgrens\nlabel C',color=DARK,fontsize=7.5,va='center')
ax[0].set_title('Daggemiddelde temperatuur De Bilt, 2025',loc='left');ax[0].set_ylabel('°C');ax[0].set_xticks([0,91,182,274,364]);ax[0].set_xticklabels(['jan','apr','jul','okt','dec'])
tt=np.linspace(-10,20,100)
for lab,lf,col in [('nieuwbouw',1.15,PUR),('label C',1.0,TEAL),('label E–G',.85,PINK)]:
  ax[1].plot(tt,np.clip((3.1+.09*tt)*lf,1.5,5.2),color=col,lw=1.6,label=lab)
ax[1].set_title('COP lucht/water-warmtepomp',loc='left');ax[1].set_xlabel('buitentemperatuur (°C)');ax[1].legend(fontsize=8)
fig.savefig('fig/f2_temp_cop.png');plt.close()
# F3 zon: dagvorm in de zomer naast de zonnestand
fig,ax=plt.subplots(figsize=(7.2,2.4))
z=shape('zon',zom);tc=t+.125
lat=np.radians(52.37);n=196;dec=np.radians(23.45)*np.sin(2*np.pi*(284+n)/365)
H=np.radians((tc-13.77)*15);cz=np.clip(np.sin(lat)*np.sin(dec)+np.cos(lat)*np.cos(dec)*np.cos(H),0,None)
ax.plot(tc,z/z.max(),color=ORA,lw=1.8,label='Energie Buurtlab')
ax.plot(tc,cz/cz.max(),color=DARK,lw=1.4,ls='--',label='zonnestand Amsterdam')
ax.set_xticks([0,4,8,12,16,20,24]);ax.set_xlabel('uur van de dag (lokale tijd)');ax.set_ylabel('genormaliseerd (–)');ax.legend(fontsize=8,loc='upper left')
fig.savefig('fig/f3_pv.png');plt.close()
# F4 EV profielen
fig,ax=plt.subplots(figsize=(7.2,2.4))
for c,col,l in [('ev_normaal',PUR,'ongestuurd'),('ev_netbewust',TEAL,'netbewust'),('ev_pooling',ORA,'capaciteitspooling'),('ev_v2g',PINK,'V2G')]:
  ax.plot(t,d[c].values.reshape(-1,96).mean(0),color=col,lw=1.6,label=l)
ax.axhline(0,color=GREY,lw=.6);ax.set_xticks([0,4,8,12,16,20,24]);ax.set_xlabel('uur van de dag');ax.set_ylabel('vermogen / jaargemiddelde (–)');ax.legend(fontsize=8,ncol=4,loc='lower center',bbox_to_anchor=(.5,1.02));ax.set_title('',loc='left')
fig.savefig('fig/f4_ev.png');plt.close()
# F5 gelijktijdigheid en F7 dagpatronen: uitkomsten van de app zelf (laden.json, gemaakt met laden.py)
import json
D=json.load(open('laden.json'));Ns=[n for n,_ in D['pk']['straat']]
fig,ax=plt.subplots(1,2,figsize=(7.2,2.7),sharey=True)
for a,(k,kwh,tt) in zip(ax,[('straat',7975,'Openbaar (7.975 kWh per laadpunt)'),('thuis',2835,'Thuis (2.835 kWh per laadpunt)')]):
  y=[v for _,v in D['pk'][k]];a.plot(Ns,y,'o-',color=PUR,lw=1.8,ms=4,label='losse sessies');a.plot(Ns,[d.ev_normaal.max()*kwh/8760]*len(Ns),'--',color=PINK,lw=1.6,label='gemiddeld ElaadNL-profiel')
  a.set_xscale('log');a.set_xticks(Ns);a.set_xticklabels(Ns);a.minorticks_off();a.set_xlabel('aantal laadpunten');a.set_title(tt,loc='left')
  for n,v in zip(Ns,y):a.annotate(f'{v:.1f}'.replace('.',','),(n,v),textcoords='offset points',xytext=(4,5),fontsize=7,color=PUR)
ax[0].set_ylim(0,12.5);ax[0].set_ylabel('jaarpiek per laadpunt (kW)');ax[1].legend(fontsize=8)
fig.tight_layout();fig.savefig('fig/f5_gelijktijdigheid.png');plt.close()
W=json.load(open('liev_week.json')) # LIEV-profielen, typische week in lokale tijd (tools/laadpatroon.py)
fig,ax=plt.subplots(1,3,figsize=(7.2,2.5))
for a,(k,l,c) in zip(ax,[('straat','Openbaar',PUR),('thuis','Thuis',PINK),('werk','Werk',TEAL)]):
  v=np.array(W[k]).reshape(7,96)[:5].mean(0);a.plot(t,D['dag'][k][0],color=c,lw=1.8,label='Energie Buurtlab');a.plot(t,v,color=DARK,lw=1,ls='--',label='LIEV')
  a.set_title(l,loc='left');a.set_xticks([0,6,12,18,24]);a.set_xlabel('uur van de dag');a.legend(fontsize=7.5,handlelength=1,handletextpad=.4,borderaxespad=0,loc='upper right' if k=='werk' else 'upper left')
ax[0].set_ylabel('vermogen / jaargemiddelde (–)');fig.tight_layout()
fig.savefig('fig/f7_laadpatronen.png');plt.close()
# F6 verbruik per woning naar oppervlakte
fig,ax=plt.subplots(figsize=(7.2,2.4));mm=[25,50,75,100,150,250];kk=np.array([1150,1280,1780,2130,2920,3970])
for l,f,c in [('Vrijstaand',1.38,ORA),('Rijwoning',1.09,PINK),('Appartement',1.0,PUR)]: ax.plot(mm,kk*f,color=c,lw=1.8,label=l)
ax.set_xlabel('oppervlakte (m²)');ax.set_ylabel('kWh per jaar');ax.set_ylim(0,6000);ax.set_xticks([25,50,75,100,150,200,250]);ax.legend(fontsize=8)
ax.yaxis.set_major_formatter(FuncFormatter(lambda v,p:f'{v:,.0f}'.replace(',','.')))
_sf(fig,'fig/f6_woningverbruik.png');plt.close()
# F8 gemeten verloop van grote aansluitingen in vier buurten: het veld g.p in verbruik/<buurt>.json van de datarepo's (12 maanden x 3 soorten dagen x 24 uur)
import base64,glob,os
VB=os.environ.get('DATA','../../..')+'/buurtlab-data*/verbruik/'
G={c:json.load(open(f[0])).get('g') for c in ('BU0363KP01','BU03940674','BU03940782','BU01840004') if (f:=glob.glob(VB+c+'.json'))};gw=np.array([5,1,1.2])/7.2
if len(G)==4 and all(G.values()):
 fig,ax=plt.subplots(1,2,figsize=(7.2,2.7),sharey=True)
 for a,(m,tt) in zip(ax,[(0,'Werkdag, januari'),(6,'Werkdag, juli')]):
  for c,col,l in [('BU0363KP01',PUR,'Zuidas-Noord (kantoren)'),('BU03940674',PINK,'Schiphol-Rijk (datacenters)'),('BU03940782',TEAL,'Rijsenhout (kassen)'),('BU01840004',ORA,'Haven en industrieterrein Urk')]:
   p=np.frombuffer(base64.b64decode(G[c]['p']),np.uint8).reshape(12,3,24).astype(float);a.plot(np.arange(24)+.5,p[m,0]/(p*gw[None,:,None]).sum(1).mean(),color=col,lw=1.6,label=l)
  a.set_title(tt,loc='left');a.set_xticks([0,6,12,18,24]);a.set_xlabel('uur van de dag');a.set_ylim(0)
 ax[0].set_ylabel('vermogen / jaargemiddelde (–)');fig.legend(*ax[0].get_legend_handles_labels(),fontsize=8,loc='upper center',bbox_to_anchor=(.5,-.06),ncol=2)
 fig.savefig('fig/f8_groteklanten.png');plt.close()
# F9 woningen met een eigen plek naast de thuisladers in de Outlook. eigenplek.json: per buurt [plek, thuisladers in 2050 (midden), beide per 100 woningen; woningen; 1 = minder dan 1 woning per hectare]
E=np.array(json.load(open('eigenplek.json')),float);K=E[E[:,3]==0];B=E[E[:,3]==1]
fig,ax=plt.subplots(figsize=(4.9,3.7))
ax.plot([0,100],[0,100],color='#8a8f98',lw=1,ls='--',zorder=1);ax.text(86,90,'evenveel',color='#5d626b',fontsize=8,rotation=36,ha='center',va='bottom')
ax.scatter(K[:,0],K[:,1],s=np.clip(K[:,2]/60,4,40),color=PUR,alpha=.22,lw=0,zorder=2);ax.scatter(B[:,0],B[:,1],s=np.clip(B[:,2]/60,5,40),color=ORA,alpha=.6,lw=0,zorder=3)
ax.set_xlim(0,101);ax.set_ylim(0,121);ax.set_xticks([0,25,50,75,100]);ax.set_yticks([0,25,50,75,100]);ax.set_xlabel('woningen met een eigen plek, per 100 (dit model)');ax.set_ylabel('thuisladers per 100 woningen (Outlook, 2050)')
h=[plt.Line2D([],[],marker='o',ls='',color=c,ms=6,alpha=a) for c,a in((PUR,.7),(ORA,.9))];ax.legend(h,['buurt, 1 woning per hectare of meer','buurt, minder dan 1 woning per hectare'],fontsize=8,loc='lower left',bbox_to_anchor=(-.02,1.0),ncol=2,frameon=False,handletextpad=.2,columnspacing=1.2)
fig.savefig('fig/f9_eigenplek.png');plt.close()
# F10 airco's: vraag van woonbuurten bij warmte en bij kou, naast het model. airco.json komt uit tools/airco.py --json
A=json.load(open('airco.json'));fig,ax=plt.subplots(1,2,figsize=(7.2,2.9),gridspec_kw={'wspace':.3})
x=np.linspace(8,29,50)
for k,col,l in [('overig',PUR,'Gelderland, Flevoland en Friesland'),('west',TEAL,'Noord- en Zuid-Holland')]:
  p=np.array(A[k]['punten']);ax[0].scatter(p[:,0],p[:,1],s=14,color=col,alpha=.55,lw=0);ax[0].plot(x,A[k]['deel']/100*(64+13*np.cos(2*np.pi*5/24))*np.clip(x-20,0,None),color=col,lw=1.6,label=l)
ax[0].set_title('Warmte: extra vraag 22–24 uur',loc='left');ax[0].set_xlabel('temperatuur, uitgesmeerd (°C)');ax[0].set_ylabel('W per woning');ax[0].set_ylim(-60,240);ax[0].legend(fontsize=7.5,loc='upper left',frameon=False)
m,v=np.array(A['kou_alles']);h=np.arange(24)+.5;n=m[1:5].mean();ax[1].plot(h,m,color=PUR,lw=1.6,label='gemeten');ax[1].plot(h,n+v,color=PINK,lw=1.6,ls='--',label="nachtniveau plus airco's van nu");ax[1].axhline(n,color=GREY,lw=.8)
ax[1].set_title('Kou: extra vraag per graad kouder',loc='left');ax[1].set_xlabel('uur van de dag');ax[1].set_ylabel('W per graad per woning');ax[1].set_xticks([0,6,12,18,24]);ax[1].set_ylim(0,20);ax[1].legend(fontsize=7.5,loc='lower center',frameon=False)
fig.savefig('fig/f10_airco.png');plt.close()
