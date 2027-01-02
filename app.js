/* Energie Buurtlab: 3D buurtmodel met kwartierprofielen 2025. */
{
const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nf=new Intl.NumberFormat('nl-NL',{maximumFractionDigits:0}),nf1=new Intl.NumberFormat('nl-NL',{maximumFractionDigits:1});
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const Q=35040,DT=.25,QD=96,DAYS=365,dow=d=>(d+2)%7; // 1 jan 2025 = woensdag
const MNL=['januari','februari','maart','april','mei','juni','juli','augustus','september','oktober','november','december'];
const MD=[31,28,31,30,31,30,31,31,30,31,30,31],MN=['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'],WD=['ma','di','wo','do','vr','za','zo'];
const dayStr=(d,short)=>{let m=0,dd=d;while(dd>=MD[m]){dd-=MD[m];m++}return short?WD[dow(d)]+' '+(dd+1):WD[dow(d)]+' '+(dd+1)+' '+MN[m]};
const when=q=>{const d=Math.floor(q/QD),m=(q%QD)*15;return dayStr(d)+', '+String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')};
const rngF=a=>()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const gauss=r=>Math.sqrt(-2*Math.log(r()+1e-9))*Math.cos(2*Math.PI*r());
const norm=a=>{let s=0;for(const v of a)s+=v;if(s>0)for(let i=0;i<a.length;i++)a[i]/=s;return a};
const maxOf=a=>{let m=-Infinity;for(const v of a)if(v>m)m=v;return m};

/* ---------- data ---------- */
let P=null,TRAFO={},S={};
const SCHED={
 woon:null,
 winkel:(d,h)=>dow(d)<6?(h>=8&&h<21):(h>=12&&h<18),
 kantoor:(d,h)=>dow(d)<5&&h>=8&&h<18,
 onderwijs:(d,h)=>dow(d)<5&&h>=8&&h<17,
 logies:()=>true,
 sport:(d,h)=>dow(d)<5?(h>=17&&h<23):(h>=9&&h<18),
 industrie:(d,h)=>(dow(d)<5&&h>=6&&h<22)||(dow(d)===5&&h>=6&&h<14)};
const wDhw=[.1,.05,.05,.05,.1,.4,1.4,1.8,1.2,.7,.5,.5,.5,.4,.4,.5,.7,1,1.3,1.4,1.2,.9,.5,.25];
async function loadData(){
 // compacte binaire profielen (uint16 per kolom, zie profielen/maak_bin.py); bron: profielen_2025.csv
 const [meta,buf,lp]=await Promise.all([fetch('profielen/profielen_2025.json?v=1').then(r=>r.json()),fetch('profielen/profielen_2025.bin?v=1').then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.arrayBuffer()}),fetch('profielen/laadpatroon.json?v=2').then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.json()})]);
 const U=new Uint16Array(buf);P={};zetLaad(lp);
 meta.cols.forEach((c,k)=>{const a=new Float32Array(Q),o=k*meta.q,sc=(c.hi-c.lo)/65535;for(let q=0;q<Q;q++)a[q]=c.lo+U[o+q]*sc;P[c.n]=a});
 P.datacenter=new Float32Array(Q).fill(1); // dag en nacht evenveel: in buurten met vooral datacenters is het hoogste kwartier van het jaar 1,13 keer het gemiddelde
 try{TRAFO=await (await fetch('profielen/trafos_liander.json')).json()}catch(e){TRAFO={}}
 S.dhw=new Float32Array(Q);for(let q=0;q<Q;q++)S.dhw[q]=wDhw[Math.floor((q%QD)/4)]*(1+.1*Math.cos(2*Math.PI*(Math.floor(q/QD)-15)/365));norm(S.dhw)}

/* ---------- types ---------- */
const LABELS=[['A+','A+ (nieuwbouw)'],['A','A'],['B','B'],['C','C'],['D','D'],['EFG','E, F of G']];
/* Warmteklasse: het label, met nieuwbouw (vanaf 2006, label A of hoger) apart. Zonder bouwjaar, dus zelf geplaatst, telt A+ als nieuwbouw.
   SPEC: ruimteverwarming in kWh per m² per jaar, afgeleid uit het werkelijke gasverbruik per postcode-6 in 2023 (tools/gaslabel.py). Andere gebouwen
   dan woningen: 1,2 keer zoveel (aanname). LF: factor op de COP, want een beter geïsoleerd gebouw heeft genoeg aan water van een lagere temperatuur.
   GRENS: onder deze buitentemperatuur (°C) wordt er gestookt, 15,5 bij label C. De warmte van zon, mensen en apparaten dekt dan 4,5 graden van het
   verschil met 20 °C binnen. Die warmte is per m² voor elke klasse gelijk genomen, dus een beter geïsoleerd gebouw begint later met stoken. */
const SPEC={N:27,A:44,B:47,C:56,D:63,EFG:69},GRENS={N:13.4,A:14.8,B:15,C:15.5,D:15.8,EFG:16},LF={N:1.15,A:1.12,B:1.05,C:1,D:.92,EFG:.85};
const klas=(o,l=o.label)=>l==='A+'||l==='A'?(o.bj>0?o.bj>=2006:l==='A+')?'N':'A':l;
const VERW=[['gas','Cv-ketel (gas)'],['hybride','Hybride warmtepomp'],['wp_lucht','Lucht/water-warmtepomp'],['wp_bodem','Bodemwarmtepomp'],['warmtenet','Warmtenet'],['elektrisch','Elektrisch (direct)']];
const KW=[[3.7,'3,7 kW'],[7.4,'7,4 kW'],[11,'11 kW'],[22,'22 kW']];
const FUNCS={winkel:[['winkel','Winkel']],kantoor:[['kantoor','Kantoor of zorg'],['onderwijs','Onderwijs'],['logies','Logies'],['sport','Horeca, bijeenkomst of sport']],fabriek:[['industrie','Industrie, bedrijf of opslag'],['datacenter','Datacenter']]};
// kantoor en industrie: CBS Energiekentallen utiliteitsbouw (83374NED, 2012); industrie = groothandel zonder koeling, want het BAG-doel
// industriefunctie is in de stad vooral opslag en werkplaats. Productiebedrijven liggen veel hoger (ECN-E--15-068: 62-642)
// winkel: gemeten in postcodes met vooral winkels (Liander-register 2026: 133, CBS 2022: 127). Onderwijs en logies zijn aannames
// datacenter: RVO, verbruik in 2025 van 44 datacenters gedeeld door hun totale oppervlakte
const KWHM2={winkel:130,kantoor:65,onderwijs:45,logies:110,industrie:50,datacenter:1900};
// bijeenkomst en sport (in de BAG ook horeca) naar grootte van het verblijfsobject: klein is meestal horeca. Afgeleid uit CBS-leveringen aan
// bedrijven per postcode-6 (2022) waar deze functie 80% of meer van het oppervlak heeft. Ertussen vloeiend op logaritmische schaal
const KWH_BIJ=[[75,200],[300,110],[1000,50]];
function kental(f,m2){if(f!=='sport')return KWHM2[f];const L=KWH_BIJ,m=clamp(+m2||0,L[0][0],L[2][0]),[a,b]=m<L[1][0]?[L[0],L[1]]:[L[1],L[2]];return a[1]+(b[1]-a[1])*Math.log(m/a[0])/Math.log(b[0]/a[0])}
// o.km2: gemiddeld kental bij het importeren, als er meerdere verblijfsobjecten in het blok zitten
const kwhM2=(o,f)=>+o.km2||kental(f,o.m2);
const TYPES={
 rij:{l:'Rijwoningen',cat:'w',dhw:1800,d:{aantal:6,m2:110,label:'C',verw:'gas',pv:0,lp:1,lpkw:11,evkwh:2500}},
 vrij:{l:'Vrijstaand',cat:'w',dhw:1800,d:{aantal:1,m2:160,label:'B',verw:'wp_lucht',pv:6,lp:1,lpkw:11,evkwh:2500}},
 app:{l:'Appartementen',cat:'w',dhw:1500,d:{aantal:24,m2:75,label:'B',verw:'warmtenet',pv:15,lp:4,lpkw:11,evkwh:2500}},
 winkel:{l:'Winkel',cat:'u',d:{func:'winkel',m2:1200,label:'C',verw:'gas',pv:60,lp:4,lpkw:11,evkwh:2000}},
 kantoor:{l:'Kantoor',cat:'u',d:{func:'kantoor',m2:2500,label:'B',verw:'wp_lucht',pv:80,lp:10,lpkw:11,evkwh:2500}},
 fabriek:{l:'Bedrijfspand',cat:'u',d:{func:'industrie',m2:3000,label:'D',verw:'gas',pv:150,lp:2,lpkw:11,evkwh:2500}},
 laadplein:{l:'Laadplein',cat:'l',d:{lp:8,lpkw:11,gebruik:'publiek',evkwh:4000}},
 batterij:{l:'Batterij',cat:'b',d:{kwh:500,kw:125,bstrat:'piek',doel:0}}};
/* Stroom per woning zonder elektrisch verwarmen: naar m², type en bouwjaar. Afgeleid uit het gemiddelde verbruik per postcode-6 (CBS 2023)
   en de BAG-woningen in Amsterdam (tools/woningverbruik.py). Tussen de m²-punten rechte lijnen, daarbuiten vlak. */
const KWH_M2=[[25,1150],[50,1280],[75,1780],[100,2130],[150,2920],[250,3970]],KWH_TYPE={app:1,rij:1.09,vrij:1.38},KWH_BJ=[[1946,1.01],[1965,1.05],[1975,1.05],[1992,1],[2006,.99],[2015,1.06],[1e9,.97]];
function kwhWoning(type,m2,bj){const L=KWH_M2,m=clamp(+m2||80,L[0][0],L[L.length-1][0]);let i=1;while(L[i][0]<m)i++;const[a,x]=L[i-1],[b,y]=L[i];
 return(x+(y-x)*(m-a)/(b-a))*KWH_TYPE[type]*(bj>1000?KWH_BJ.find(r=>bj<r[0])[1]:1)}
const ICON={
 rij:'<path d="M2 13l5-5 5 5 5-5 5 5v9H2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
 vrij:'<path d="M4 12l8-7 8 7v9H4z M10 21v-5h4v5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
 app:'<path d="M6 2h12v20H6z M9 6h2M13 6h2M9 10h2M13 10h2M9 14h2M13 14h2" fill="none" stroke="currentColor" stroke-width="1.8"/>',
 winkel:'<path d="M3 9h18v12H3z M2 9l2-5h16l2 5 M9 21v-6h6v6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
 kantoor:'<path d="M5 3h14v18H5z M8 7h8M8 11h8M8 15h8" fill="none" stroke="currentColor" stroke-width="1.8"/>',
 fabriek:'<path d="M2 21V11l5 3v-3l5 3v-3l5 3V4h3v17z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
 laadplein:'<path d="M7 2h8v20H7z M11 6l-2 5h4l-2 5 M15 8h3v8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
 batterij:'<path d="M3 7h16v10H3z M19 10h2v4h-2 M7 10v4M11 10v4M15 10v4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'};
const STRATS=[['ongestuurd','Ongestuurd laden (losse sessies)'],['netbewust','Netbewust laden: begrensd tussen 16 en 21 uur'],['dynamisch','Dynamisch slim laden op buurtbelasting'],
 ['e_normaal','ElaadNL-profiel ongestuurd (gemiddeld, zoals SlimLaden)'],['e_netbewust','ElaadNL-profiel netbewust'],['e_pooling','ElaadNL-profiel capaciteitspooling'],['e_v2g','ElaadNL-profiel V2G']];
const SNOTE={ongestuurd:'Elke sessie laadt direct op vol vermogen vanaf aankomst. Dit is de referentie.',
 netbewust:'Zoals de netbewust-ladenpilots: in het avondpiekvenster wordt het laadvermogen begrensd, daarna laden alle auto\'s tegelijk op vol vermogen door. De piek na 21 uur is een gevolg van dit beleid.',
 dynamisch:'Elke sessie verdeelt zijn energie over de kwartieren met de laagste buurtbelasting binnen de verblijfsduur. Dit is de bovengrens van wat sturing kan opleveren.',
 e_normaal:'Schaalt het gemiddelde ElaadNL-profiel met de laadvraag. Zo rekent SlimLaden. Bij weinig laadpunten valt de piek te laag uit.',
 e_netbewust:'Gemiddeld ElaadNL-profiel met netbewust laden, zoals in SlimLaden.',e_pooling:'Gemiddeld ElaadNL-profiel met capaciteitspooling, zoals in SlimLaden.',e_v2g:'Gemiddeld ElaadNL-profiel met V2G, zoals in SlimLaden.'};
/* Slim laden aan de thuislader: een deel van de eigen laadpunten (state.ths, %) volgt state.thst, de rest de gewone laadstrategie. Zonder keuze is dat de
   helft, dynamisch: dan past de jaarpiek beter bij 41 gemeten laagspanningskabels met laadpunten (FeederBW) en bij slimme meters in Vlaanderen (VITO). */
const THS0=50,thsNu=()=>state.ths??THS0;
const SLIM=[['netbewust','Netbewust: begrensd 16–21 uur'],['dynamisch','Dynamisch op buurtbelasting'],['e_netbewust','ElaadNL-profiel netbewust'],['e_v2g','ElaadNL-profiel V2G']];
const slimKeus=()=>SLIM.some(x=>x[0]===state.thst)?state.thst:'dynamisch';
const stuur=()=>({strat:state.strat||'ongestuurd',nbkw:state.nbkw??4,...(state.ths!=null?{ths:state.ths}:{}),...(state.thst?{thst:state.thst}:{})}); // instellingen die bij een andere buurt blijven staan
const ECOL={e_normaal:'ev_normaal',e_netbewust:'ev_netbewust',e_pooling:'ev_pooling',e_v2g:'ev_v2g'};

// uitleg bij de schuif voor slim laden aan de thuislader
function slimTekst(){const {st,tst,slim}=R.ctx,aan=thsNu()>0&&tst!==st,O=state.objs.filter(o=>o.lp>0&&pattern(o)==='thuis'),n=O.reduce((t,o)=>t+(o.lp|0),0),m=O.reduce((t,o)=>t+(slim.has(o.id)?slim.get(o.id).size:0),0);
 return(n?`Het model heeft nu ${nf.format(n)} eigen ${n>1?'laadpunten':'laadpunt'} bij woningen${aan?`, waarvan er ${nf.format(m)} slim ${m===1?'laadt':'laden'}.${m<n?' De andere volgen de laadstrategie hierboven.':''}`:`. ${n>1?'Die volgen':'Dat volgt'} de laadstrategie hierboven.`}`
   :state.buurt?'Er zijn nu geen thuisladers in het model: wie nu thuis laadt, zit in het stroomverbruik van de woningen. Ze komen erbij als je het aandeel elektrische auto\'s verhoogt.':'Er zijn nu geen eigen laadpunten bij woningen.')
  +(aan?` ${SNOTE[tst]}${ECOL[tst]?' Bij weinig laadpunten valt de piek met een gemiddeld profiel te laag uit.':''}`:thsNu()>0?' Beide keuzes zijn nu gelijk, dus deze schuif verandert niets.':'')
  +` De schuif begint op ${THS0}%. Daarmee past de piek beter bij metingen van Duitse laagspanningskabels en Vlaamse slimme meters dan zonder slim laden. Op 0% volgen alle thuisladers de laadstrategie hierboven. In het Nationaal Laadonderzoek 2026 gebruikt 90% van de thuisladers een vorm van slim laden. Laden op stroomprijs of eigen zonnestroom zit niet in dit model.`}

/* ---------- simulation ---------- */
/* Rekenkern: elk gebouw is een som van coëfficiënt × eenheidsreeks. De eenheidsreeksen (profiel, of verwarming × label × rooster)
   worden één keer berekend; per trafo tellen we alleen coëfficiënten op. Pieken per gebouw volgen later (objStat). */
const UNIT={},WARM={};
// ruimteverwarming over het jaar per functie en warmteklasse: aandeel per kwartier (a), hoogste aandeel (top) en de som van de graden onder de stookgrens (som)
// Woningen: van 6 tot 9 uur 10% meer en 's nachts 5% minder. Warmtepompen draaien vrij gelijkmatig door; zo past het bij 556 Zwitserse woningen met een warmtepomp (HEAPO)
function warmte(f,l){const k=f+'|'+l;if(WARM[k])return WARM[k];const a=new Float32Array(Q),T=P.temp,open=SCHED[f];let som=0;
 for(let q=0;q<Q;q++){const g=GRENS[l]-T[q];if(g<=0)continue;const d=Math.floor(q/QD),h=Math.floor((q%QD)/4),o=open&&open(d,h);
  som+=a[q]=g*(open?(o?1:.4)*(o&&!open(d,h-1)?1.4:1):h>=6&&h<23?(h<9?1.1:1):.95)}
 norm(a);return WARM[k]={a,som,top:maxOf(a)}}
// stroom (kW) voor een warmtevraag qh (kWh per kwartier) bij buitentemperatuur T, per verwarmingssysteem
const elek=(a,lf,cap,qh,T)=>{const ca=clamp((3.1+.09*T)*lf,1.5,5.2);return(a==='elektrisch'?qh:a==='wp_lucht'?qh/ca:a==='wp_bodem'?qh/(4.3*lf):a==='hybride'?Math.min(qh,cap)/ca:0)/DT};
function unit(k){if(UNIT[k])return UNIT[k];const[t,a,l,f]=k.split('|');if(t==='b')return UNIT[k]=P[a];if(t==='p')return UNIT[k]=P.zon;if(t==='k')return UNIT[k]=kookReeks();if(t==='c'||t==='v')return UNIT[k]=aircoReeks(t);
 const u=new Float32Array(Q),T=P.temp,lf=LF[l];
 if(t==='h'){const w=warmte(f,l),cap=.6*w.top;
  for(let q=0;q<Q;q++)u[q]=elek(a,lf,cap,w.a[q],T[q])}
 else{const d=a==='elektrisch'?1:a==='wp_lucht'?1/2.6:a==='wp_bodem'?1/(3):0;for(let q=0;q<Q;q++)u[q]=S.dhw[q]*d/DT}
 return UNIT[k]=u}
/* Elektrisch koken: 175 kWh per woning per jaar (inductie, Milieu Centraal), elke dag evenveel. 75% valt rond 18:00, met een standaardafwijking van een
   half uur, de rest rond het ontbijt en de lunch (aanname). Op het drukste moment is dat 0,3 kW per woning, wat netbeheerders als gemiddelde aanhouden. */
const KOOK_KWH=175,KOOK_GAS=55; // KOOK_GAS: aandeel (%) van de woningen met gas dat nu al elektrisch kookt: 1 - 39,8% (kookt op gas) / 87,7% (gebruikt gas), landelijk
/* Welk deel van de woningen in een gebouw gaat van koken op gas naar elektrisch koken? Zonder gasverwarming is elektrisch koken standaard. Met een cv-ketel
   of hybride warmtepomp bepaalt de schuif het deel (scen.kook), met KOOK_GAS als stand van nu. Wie nu al elektrisch kookt, zit in het stroomverbruik van nu;
   een woning die bij het inladen al geen gasverwarming had, telt dus nooit extra. */
const metGas=v=>v==='gas'||v==='hybride',kookDeel=()=>state.scen&&state.scen.kook!=null?clamp(state.scen.kook,KOOK_GAS,100):KOOK_GAS;
const overstapKoken=o=>!o.src||!metGas(o.verw0||o.verw)?0:((metGas(o.verw)?kookDeel():100)-KOOK_GAS)/100;
function kookReeks(){const d=new Float32Array(QD),u=new Float32Array(Q);for(const[m,sd,w]of[[18,.5,.75],[12.5,.75,.15],[8,.75,.1]])for(let q=0;q<QD;q++)d[q]+=w*24/(sd*Math.sqrt(2*Math.PI))*Math.exp(-((((q+.5)/4-m)/sd)**2)/2);
 const g=d.reduce((t,v)=>t+v,0)/QD;for(let q=0;q<Q;q++)u[q]=d[q%QD]/g;return u}
/* Airco's in woningen, aangestuurd door de buitentemperatuur, uitgesmeerd met een halfwaardetijd van 18 uur: een huis warmt langzaam op en koelt langzaam af.
   - Koelen: een woning met een airco en een verbruik van 3.500 kWh per jaar vraagt 64 W voor elke graad boven 20 °C, met een dagverloop (77 W rond 18 uur, 51 W
     rond 6 uur). Bij een ander jaarverbruik naar verhouding, want zo zijn de gebiedsprofielen opgebouwd. Afgeleid uit de vraag van 176.000 woningen van mei tot en
     met 5 juli 2026 (gebiedsprofielen van de netbeheerders en KNMI De Bilt, tools/airco.py).
   - Verwarmen: een vaste airco levert gemiddeld 18% van de warmte in een woning met cv-ketel en gebruikt 1 kWh stroom per 2,6 kWh warmte (CBS 85523NED, 2025:
     1.170 kWh warmte en 450 kWh stroom per airco, ook als die alleen koelt). Hoe kouder onder 15,5 °C, hoe meer. Uur van de dag: TNO 2026 R10085.
   AC_NU: woningen met een vaste airco op 1 januari 2026 (%), in Noord- en Zuid-Holland en in de rest van het gebied (CBS, bezit per provincie in 2023, opgehoogd
   met de groei sindsdien). Per vaste airco zijn er 0,46 mobiele; die koelen alleen. */
const AC_NU=[13,22],AC_ALLE=1.46,AC_KWH=3500,AC_UUR=[.15,.15,.15,.15,.15,.15,.5,.5,.5,.6,.6,.6,.65,.65,.65,.9,.9,.9,1,1,1,1,1,.15],AC_STOOK=15.5,AC_WARM=.18/2.6;
const WEST=[852,880,1525,1598,1696,1884,1892,1901,1911,1916,1942,1980],acNu=()=>{const b=state.buurt,c=b?+(b.codes?b.codes[0]:b.code||'').slice(2,6):0;return AC_NU[c>=358&&c<=638||WEST.includes(c)?0:1]};
const acDeel=()=>state.scen&&state.scen.airco!=null?clamp(state.scen.airco,acNu(),100):acNu(),acWarm=()=>!(state.scen&&state.scen.acv===0);
let TGL=null;const gladT=()=>{if(!TGL){TGL=new Float32Array(Q);const f=1-.5**(DT/18);let x=P.temp[0];for(let q=0;q<Q;q++)TGL[q]=x+=f*(P.temp[q]-x)}return TGL};
const acUur=q=>{const x=(q%QD+.5)/4-.5,i=Math.floor(x),f=x-i;return AC_UUR[(i+24)%24]*(1-f)+AC_UUR[(i+1)%24]*f}; // rechte lijn tussen het midden van de uren
let acN=0; // maakt van uur x graden een reeks van samen 1 kWh per jaar
function aircoReeks(t){const u=new Float32Array(Q),T=gladT();
 if(t==='c')for(let q=0;q<Q;q++)u[q]=(64+13*Math.cos(2*Math.PI*(((q%QD)+.5)/4-18)/24))/1000*Math.max(0,T[q]-20);
 else{let s=0;for(let q=0;q<Q;q++)s+=u[q]=acUur(q)*Math.max(0,AC_STOOK-T[q]);acN=1/(s*DT);for(let q=0;q<Q;q++)u[q]*=acN}
 return u}
/* Airco's van één blok. acX: deel van de woningen dat er in het scenario een vaste airco bij krijgt. acKoel: deel dat koelt, met een vaste of een mobiele; een nieuwe
   vaste airco komt ook bij mensen die al een mobiele hebben. De airco's van nu zitten al in het jaarverbruik (ann). Hun koeling komt op de warme dagen terecht en gaat
   als vast vermogen van het basisverbruik af, zodat het jaarverbruik gelijk blijft. Hun verwarming zit in het winterverbruik van het woonprofiel. Verwarmen telt
   alleen bij een cv-ketel, want dan vervangt de airco gas (shA: warmtevraag per jaar). */
const acX=()=>(acDeel()-acNu())/100,acKoel=x=>{const n=acNu()/100;return n*AC_ALLE+x*(1-(AC_ALLE-1)*n/(1-n))};
function aircoTermen(o,ann,shA){if(!o.src)return[];const x=acX(),e=ann/AC_KWH,t=[['h','c',e*acKoel(x)],['b','b|datacenter',-e*acKoel(0)*jaar('c')/8760]];
 if(x>0&&o.verw==='gas'&&acWarm())t.push(['h','v',x*shA*AC_WARM]);return t}
// termen van één gebouw: [soort b|h|p, eenheidsreeks, coëfficiënt]
function termen(o){const ty=TYPES[o.type],t=[];if(ty.cat==='l'||ty.cat==='b')return t;let f='woon',ann,shA,dhwA=0;
 if(ty.cat==='w'){ann=(+o.ekwh||kwhWoning(o.type,o.m2,o.bj)*(+o.kf||1))*o.aantal;shA=SPEC[klas(o)]*(o.wf||1)*o.m2*o.aantal;dhwA=ty.dhw*o.aantal}
 else{f=o.func||ty.d.func;ann=kwhM2(o,f)*o.m2;shA=f==='datacenter'?0:SPEC[klas(o)]*1.2*o.m2}
 t.push(['b','b|'+f,ann/8760]);const kk=ty.cat==='w'?overstapKoken(o):0;if(kk>0)t.push(['b','k',kk*o.aantal*KOOK_KWH/8760]);if(ty.cat==='w')t.push(...aircoTermen(o,ann,shA));
 if(o.verw!=='gas'&&o.verw!=='warmtenet'){if(shA>0)t.push(['h','h|'+o.verw+'|'+klas(o)+'|'+f,shA]);if(dhwA>0&&o.verw!=='hybride')t.push(['h','d|'+o.verw+'|',dhwA])}
 if(o.pv>0)t.push(['p','p',o.pv*900/8760]);return t}
// stroom voor warmtepompen en elektrisch verwarmen per jaar (kWh), zonder airco's
const JAAR={},jaar=u=>JAAR[u]??(JAAR[u]=unit(u).reduce((s,v)=>s+v,0)*DT);
const warmteKwh=o=>P?termen(o).reduce((s,[,u,c])=>u[0]==='h'||u[0]==='d'?s+c*jaar(u):s,0):0;
const pattern=o=>{const c=TYPES[o.type].cat;return c==='w'?(o.lpo==='straat'?'straat':'thuis'):o.type==='winkel'?'publiek':c==='u'?'werk':o.gebruik};
/* Wanneer auto's laden komt uit de LIEV WP4-profielen (ElaadNL) voor thuis, publiek en werk. profielen/laadpatroon.json geeft per kwartier van
   een typische week de aankomstkans waarbij ongestuurd laden dat profiel oplevert, plus een seizoensfactor (tools/laadpatroon.py). Voor thuis zijn de dagen gemiddeld en een half uur uitgesmeerd.
   Bezoek bij winkels volgt het publieke profiel. Aannames, want ze staan niet in LIEV: aantal sessies, energie, vermogen en verblijfsduur.
   Openbaar: gemiddeld 19 kWh met een lange staart; 20% laadt op 3,7 kW, 10% op 7,4 en de rest op 11 kW. */
let LAAD=null; // {thuis|straat|werk: {c: cumulatief per dag, w: gewicht per weekdag, s: seizoen}}
function zetLaad(j){LAAD={};for(const k of['thuis','straat','werk']){const a=j[k].a,c=[],w=[];for(let d=0;d<7;d++){let t=0;const x=new Float32Array(97);for(let q=0;q<96;q++)x[q+1]=t+=a[d*96+q];c.push(x);w.push(t/10000)}
 let n=0;const av=[0,0];for(let d=0;d<7;d++)av[d>4?1:0]+=(c[d][96]-c[d][64])/(d>4?2:5)/1e4;LAAD[k]={c,w,s:j[k].s,av}}}
function komt(L,d,r){const c=L.c[dow(d)],x=r()*c[96];let a=0,b=96;while(b-a>1){const m=(a+b)>>1;if(c[m]<=x)a=m;else b=m}return(a+(x-c[a])/Math.max(1e-6,c[b]-c[a]))/4}
const MND=(()=>{const m=new Uint8Array(DAYS);let d=0;MD.forEach((n,k)=>{for(let i=0;i<n&&d<DAYS;i++)m[d++]=k});return m})();
const PAAL_KWH=7975; // per laadpunt per jaar, twee per laadpaal: meerverbruik van Amsterdamse postcodes met laadpalen (tools/registerverbruik.py)
/* Waar laden de extra elektrische auto's? Dat hangt af van de woning. Verdeling van de kilometers: Nationaal Laadonderzoek 2025 (RVO).
   Past er een auto op eigen grond, dan heeft de woning een eigen laadpunt (81% thuis, 5% openbaar, 6% werk, 7% snellader). Andere woningen
   niet (63% openbaar, 22% werk, 15% snellader). Openbaar laden komt bij de trafo van de woning.
   Het laden op het werk van alle Amsterdamse auto's is naar vloeroppervlak verdeeld over kantoren, zorg, onderwijs en bedrijven: samen 207 GWh
   per jaar als alles elektrisch rijdt, over 22,4 miljoen m². Snelladers hebben een eigen netaansluiting en tellen niet mee.
   4.000 kWh per laadpunt op het werk: ElaadNL Outlook Mobiliteit 2026 (0,29 TWh, 74.000 laadpunten). */
// o.ep: past er een auto op eigen grond (tools/eigenplek.py)? Is dat niet bekend, dan alleen bij vrijstaand en twee-onder-een-kap
const eigenPlek=o=>o.ep!=null?o.ep>0:o.type==='vrij';
const AUTO_KWH=3500,WERK_KWH=4000,WERK_M2=9.3,WERK_F=['kantoor','onderwijs','industrie'];
function verdeelLaden(objs,ex,apa){let t=0,s=0,w=0; // ex = extra aandeel elektrisch (0-1); de rest na afronden schuift door naar het volgende gebouw
 for(const o of objs){const c=TYPES[o.type].cat;
  if(c==='w'){const a=o.aantal*apa*ex;
   if(eigenPlek(o)){t+=a;o.lp=Math.floor(t);t-=o.lp;o.evkwh=Math.round(AUTO_KWH*.81);o.lpo='thuis';s+=a*.05*AUTO_KWH/PAAL_KWH}
   else{s+=a*.63*AUTO_KWH/PAAL_KWH;o.lp=Math.floor(s);s-=o.lp;o.evkwh=PAAL_KWH;o.lpo='straat'}}
  else if(c==='u'&&o.src&&WERK_F.includes(o.func)){w+=o.m2*WERK_M2*ex/WERK_KWH;o.lp=Math.floor(w);w-=o.lp;o.evkwh=WERK_KWH}}}
/* Scenario uit de ElaadNL Outlook Mobiliteit (outlook/<gemeente>.json in buurtlab-data, tools/outlook.py): energie per buurt voor thuis, openbaar
   en werk, van personen- en bestelauto's. Alleen de groei sinds 2025 komt erbij, want het laden van nu zit al in de laadpalen en het woningverbruik.
   Per buurt verdeeld en pas daarna op trafo gefilterd, zodat de MSR's samen op de buurt uitkomen: woningen naar aantal (eerst die met
   een eigen plek, tot het aandeel thuisladen op is, de rest openbaar), werk naar vloeroppervlak. */
const OL_S={laag:0,midden:1,hoog:2},OLG={};let OLB=null,OLK='';
function laadVolgorde(objs){const V=o=>eigenPlek(o)?o.type==='vrij'?0:1:o.type==='app'?3:2,W=objs.filter(o=>TYPES[o.type].cat==='w').sort((a,b)=>V(a)-V(b)||a.id-b.id),n=W.reduce((t,o)=>t+o.aantal,0);let c=0;
 for(const o of W){o.tc=Math.round((c+o.aantal/2)/n*1e4)/1e4;c+=o.aantal}
 return[n,objs.reduce((t,o)=>t+(TYPES[o.type].cat==='u'&&WERK_F.includes(o.func)?o.m2:0),0)]}
const OLP={},haalOl=c=>{const g=c.slice(2,6);return OLG[g]?null:OLP[g]||(OLP[g]=(async()=>{try{const r=await fetch(`${DATA}outlook/GM${g}.json`);if(r.ok)OLG[g]=await r.json()}catch(e){}delete OLP[g]})())};
/* Aandeel elektrische auto's nu: volledig elektrische auto's in de Outlook (2025) gedeeld door alle auto's (CBS 2024). SlimLaden geldt bij
   minder dan 100 auto's (te grof) en bij meer dan 2,5 auto per woning: daar staan vooral auto's van bedrijven, en de Outlook rekent naar bewoners.
   Is dat er ook niet, dan het gemiddelde van het Liander-gebied. De bovengrens vangt een verouderd aantal auto's op. apw = auto's per woning (CBS) */
const EV_MIN=100,EV_MAX=.3,EV_GEM=.088,EV_BRON={outlook:'ElaadNL Outlook, 2025',slimladen:'SlimLaden',gemiddeld:'gemiddelde van het gebied'};
function evAandeel(code,evl,apw){const q=OLG[code.slice(2,6)],r=q&&q.b[code],t=r&&r.t&&r.t[0],n=r?r.d[1][0][0]:0;
 return t>=EV_MIN&&n>0&&apw!=null&&apw<=2.5?{share:Math.min(EV_MAX,n/t),bron:'outlook'}:evl&&evl.cars>0?{share:evl.share,bron:'slimladen'}:{share:EV_GEM,bron:'gemiddeld'}}
async function loadOl(){const b=state.buurt,k=b&&b.ol?Object.keys(b.ol).join():'';if(OLK===k)return;OLK=k;OLB=null;if(!k)return;
 await Promise.all(Object.keys(b.ol).map(haalOl));
 if(OLK!==k)return;const o={};for(const c in b.ol){const r=OLG[c.slice(2,6)]&&OLG[c.slice(2,6)].b[c];if(r)o[c]=r}if(Object.keys(o).length)OLB=o;renderScen()}
const olJaar=j=>[2025,2030,2035,2040,2045,2050].indexOf(+j),buurtVan=o=>o.bu||state.buurt.code;
// elektrische auto's in de selectie; bij een MSR telt elke buurt mee naar het deel van haar woningen dat aan het station hangt
function olCijfers({s,j}){const won={};for(const o of state.objs)if(o.tc!=null&&TYPES[o.type].cat==='w')won[buurtVan(o)]=(won[buurtVan(o)]||0)+o.aantal;
 const r={ev:0,ph:0,T:0,n:0,rest:0,depot:0,lw:0};for(const c in OLB){const n=state.buurt.ol[c][0],f=n?(won[c]||0)/n:state.buurt.msr?0:1,q=OLB[c].d[OL_S[s]][olJaar(j)],t=OLB[c].t;if(!f)continue;
  r.n++;r.ev+=q[0]*f;r.ph+=q[1]*f;r.lw+=(q[2]+q[3])*f;r.T+=t?Math.max(t[olJaar(j)],q[0]+q[1])*f:NaN;r.rest+=q[5];r.depot+=q[6]}
 r.pct=r.T>0?Math.round(r.ev/r.T*100):null;r.pph=r.T>0?Math.round(r.ph/r.T*100):null;return r}
function verdeelOutlook(objs,{s,j},ex,apa){const O=state.buurt.ol,vol=state.buurt.ev&&state.buurt.ev.palen==null,rest=[];let t=0,p=0,w=0; // vol: laadpalen onbekend, dan het hele laden in plaats van de groei
 for(const o of objs){const c=TYPES[o.type].cat,b=OLB[buurtVan(o)],n=O[buurtVan(o)],werk=c==='u'&&o.src&&WERK_F.includes(o.func);
  if(!b||!n||!(c==='w'&&o.tc!=null||werk&&n[1])){rest.push(o);continue}
  const q=b.d[OL_S[s]][olJaar(j)],q0=b.d[OL_S[s]][0],d=k=>Math.max(0,q[k]-(vol?0:q0[k]))*1000;
  if(werk){w+=d(4)*o.m2/n[1]/WERK_KWH;o.lp=Math.floor(w);w-=o.lp;o.evkwh=WERK_KWH;continue}
  const th=d(2),pu=d(3),a=(th+pu)*o.aantal/n[0],kw=AUTO_KWH*.81;
  if(o.tc<th/(th+pu)){t+=a/kw;o.lp=Math.floor(t);t-=o.lp;o.evkwh=Math.round(kw);o.lpo='thuis'}else{p+=a/PAAL_KWH;o.lp=Math.floor(p);p-=o.lp;o.evkwh=PAAL_KWH;o.lpo='straat'}}
 verdeelLaden(rest,ex,apa)}
function sessions(o,idx){
 const out=[],n=o.lp|0,kw=+o.lpkw,kwhY=+o.evkwh,pat=pattern(o);if(!n||!kwhY||!kw||!LAAD)return out;
 const straat=pat==='straat',L=LAAD[pat]||LAAD.straat,sd=Math.min(1.9,kwhY/(365*19)); // sessies per laadpunt per dag
 const nacht=r=>clamp(7.3+gauss(r)*.8,5,10); // vertrek in de ochtend
 for(let p=0;p<n;p++){const r=rngF(o.id*7919+p*104729+13),i0=out.length;let busy=0;
  for(let d=0;d<DAYS;d++){const s=[],w=L.w[dow(d)],m=L.s[MND[d]];
   if(pat==='thuis'){if(r()<.42*w){const a=komt(L,d,r),v=nacht(r);s.push([a,a>=15?24+v:a<4?v:a+3+r()*5,m*kwhY/(365*.42)])}}
   else if(pat==='werk'){if(r()<.43*w){const a=komt(L,d,r);s.push([a,a<10?a+clamp(8.5+gauss(r)*.8,4,11):Math.max(a+3,17.5+gauss(r)*.8),m*kwhY/(365*.43)])}}
   else if(straat){const pb=(dow(d)<5?.35:.1)/Math.max(.05,L.av[dow(d)<5?0:1]); // deel van de aankomsten vanaf 16 uur dat tot de ochtend blijft (bewoners)
    for(let j=0;j<2;j++)if(r()<sd*w/2){const a=komt(L,d,r),x=r(),e=m*kwhY/(365*sd)*Math.min(4,.2-.8*Math.log(1-r()));s.push([a,a>=16&&r()<pb?24+nacht(r):a+2.8+r()*4.3,e,Math.min(kw,x<.2?3.7:x<.3?7.4:11)])}s.sort((x,y)=>x[0]-y[0])}
   else{for(let j=0;j<2;j++)if(r()<.5625*w){const a=komt(L,d,r);s.push([a,a+1.5+r()*3.5,m*kwhY/(365*1.125)])}s.sort((x,y)=>x[0]-y[0])}
   for(const [a,dp,e0,ks] of s){let aq=Math.max(d*QD+Math.round(a*4),busy);const dq=Math.min(Q,d*QD+Math.round(dp*4));if(aq>=dq)continue;
    const vd=d*QD+Math.round(dp*4); // sessies die over de jaargrens lopen: alleen het deel binnen het rekenjaar
    const k=ks||kw,e=Math.min((ks?e0:e0*(.5+r()))*(vd>Q?(Q-aq)/(vd-aq):1),k*(dq-aq)*DT);out.push([aq,dq,e,k,straat?p>>1:-1,p]);busy=dq}}
  if(straat)for(let z=0,L=out.slice(i0);z<4;z++){const f=kwhY/L.reduce((t,x)=>t+x[2],0);for(const x of L)x[2]=Math.min(x[2]*f,x[3]*(x[1]-x[0])*DT)}}
 return out}
/* Grote utiliteit heeft meestal een eigen klanttrafo op het middenspanningsnet en belast de buurttrafo dan niet.
   Automatisch vanaf state.kgrens kW basispiek (geïmporteerde buurt: 100, eigen ontwerp: uit), en al vanaf de helft als er een
   middenspanningskabel bij het pand eindigt (o.ms). Met kabel telt de piek van het hele pand, zonder kabel die van het grootste
   verblijfsobject (twintig winkels in één pand zijn geen klant), of de helft van het hele pand als dat meer is. o.pf = die piek / eigen piek
   bij het importeren. Met het aansluitingenregister tellen alleen de grote aansluitingen in het pand; kleine aansluitingen (o.pf = 0)
   hangen altijd aan de buurttrafo. Liggen er op een groot dak meer panelen dan een laagspanningsaansluiting aankan (o.zk, zie ZON_EIGEN), dan
   hangt het gebouw ook aan een klanttrafo. Per gebouw te overrulen met o.net. */
const KV_MAX=55; // kW, 3x80 A
const ZON_EIGEN=200; // kWp op een groot dak: meer past niet op een laagspanningsaansluiting van 3x250 A (173 kW)
const KGRENS=()=>state.kgrens??(state.buurt?100:0);
const PMAX={};
function basisPiek(o){if(TYPES[o.type].cat!=='u'||!P)return 0;const f=o.func||TYPES[o.type].d.func;PMAX[f]=PMAX[f]||maxOf(P[f]);return kwhM2(o,f)*o.m2/8760*PMAX[f]}
const klant=o=>TYPES[o.type].cat==='u'&&(o.net==='eigen'||o.net!=='buurt'&&KGRENS()>0&&(!!o.zk||basisPiek(o)*(o.pf??1)>=KGRENS()*(o.ms?.5:1)));
/* Gemeten verbruik van alle grote aansluitingen in een buurt samen (tools/grootverbruik.py): kWh per jaar en het gemiddelde verloop per maand, soort dag
   (werkdag, zaterdag, zon- en feestdag) en uur, 12 x 3 x 24 bytes. Hier als kW per kwartier van het rekenjaar, met rechte lijnen tussen de uren. */
const FEEST=new Set([0,110,115,148,159,358,359]),GEM=new Map(); // 2025: 1 januari, tweede paasdag, Koningsdag, Hemelvaart, tweede pinksterdag en Kerst
function gemeten(b64,kwh){const k=b64+kwh,h0=GEM.get(k);if(h0)return h0;const b=atob(b64),U=Q/4,h=new Float32Array(U),u=new Float32Array(Q);
 for(let i=0;i<U;i++){const d=i/24|0,w=dow(d);h[i]=b.charCodeAt((MND[d]*3+(FEEST.has(d)||w===6?2:w===5?1:0))*24+i%24)}
 let t=0;for(let q=0;q<Q;q++){const x=(q-1.5)/4,i=Math.floor(x),f=x-i;t+=u[q]=h[Math.max(0,i)]*(1-f)+h[Math.min(U-1,i+1)]*f}
 for(let q=0;q<Q;q++)u[q]*=kwh/(t*DT);if(GEM.size>20)GEM.clear();GEM.set(k,u);return u}
const groot=o=>TYPES[o.type].cat==='u'&&o.pf>0; // grote aansluiting volgens het register
const perFunctie=objs=>{const s={};for(const o of objs)if(groot(o))s[o.func]=(s[o.func]||0)+kwhM2(o,o.func)*o.m2;return s}; // kWh per jaar per functie
/* Klanten met een eigen trafo: het gemeten totaal van de buurt min de grote aansluitingen aan een gewone trafo. Verandert er iets aan een gebouw, dan
   schuift het totaal mee met de schatting voor dat gebouw. M = state.buurt.gv, met in M.ref de schattingen bij het importeren. */
function klantReeks(M,KL,objs,kset){const nu=perFunctie(objs),aan=perFunctie(objs.filter(o=>!kset.has(o.id))),b=gemeten(M.p,M.k).slice();
 for(const f of new Set([...Object.keys(nu),...Object.keys(M.ref)])){const k=((nu[f]||0)-(M.ref[f]||0)-(aan[f]||0))/8760,v=P[f];if(k)for(let q=0;q<Q;q++)b[q]+=k*v[q]}
 for(const f in nu){const k=(nu[f]-(aan[f]||0))/8760,v=P[f];if(k)for(let q=0;q<Q;q++)KL.b[q]-=k*v[q]} // de schatting per gebouw eruit, het gemeten deel erin
 for(let q=0;q<Q;q++)KL.b[q]+=Math.max(0,b[q]);
 // teruglevering: idem. De getelde panelen op grote daken en de geschatte van deze klanten zitten al in de meting
 if(M.r){const z=zonGroot(objs),za=zonGroot(objs.filter(o=>!kset.has(o.id))),k=(z-(M.refz??z)-za)*900/8760,w=(z-za)*900/8760,p=gemeten(M.r,M.t),v=P.zon;for(let q=0;q<Q;q++)KL.p[q]=Math.max(0,KL.p[q]-w*v[q])+Math.max(0,p[q]+k*v[q])}}
const zonGroot=objs=>objs.reduce((t,o)=>groot(o)||o.zf?t+(+o.pv||0):t,0); // kWp
const NIEUW='nieuw'; // verzamelpunt voor nieuwbouw waarvan de trafo nog niet in de Liander-data staat
// sessies per gebouw onthouden zolang de laadgegevens gelijk blijven
let SES=new Map(),SES2=null;
const sesKey=o=>[o.id,o.type,o.lp,o.lpkw,o.evkwh,o.gebruik,o.lpo].join('|');
function sessies(o){const k=sesKey(o);let v=SES.get(k);if(!v){v=sessions(o,0);SES.set(k,v)}if(SES2)SES2.set(k,v);return v}
/* Hoe laadt een object? Rijtjes [strategie, sessies, aantal laadpunten]. Welke eigen laadpunten slim laden, ligt vast per laadpunt (c.slim: object ->
   nummers): gaat het aandeel omhoog, dan komen er laadpunten bij en blijven de andere wat ze waren. */
function laadDelen(o,c){const S=c.slim.get(o.id),ss=sessies(o),n=o.lp|0;if(!S)return[[c.st,ss,n]];const d=[[c.tst,ss.filter(s=>S.has(s[5])),S.size]];if(S.size<n)d.push([c.st,ss.filter(s=>!S.has(s[5])),n-S.size]);return d}
function slimDeel(evo,st,tst){const m=new Map(),f=thsNu()/100;let n=0;if(f>0&&tst!==st)for(const o of evo)if(pattern(o)==='thuis'){const s=new Set();for(let p=0;p<(o.lp|0);p++)if((++n*.6180339887)%1<f)s.add(p);if(s.size)m.set(o.id,s)}return m}
const capVan=(s,c)=>s==='netbewust'?c.capFn:null;
// laadvermogen van één object in de n kwartieren vanaf st, opgeteld in a. Sessies van de laatste dagen tellen mee: die bepalen wat de paal nu nog levert
function laadReeks(o,c,a,st,n){for(const[s,ss,k]of laadDelen(o,c)){
  if(ECOL[s]){const f=k*o.evkwh/8760,v=P[ECOL[s]];for(let q=0;q<n;q++)a[q]+=f*v[st+q]}
  else if(s==='dynamisch'){const d=c.dyn.get(o.id)||[];for(let i=0;i<d.length;i+=2){const q=d[i]-st;if(q>=0&&q<n)a[q]+=d[i+1]}}
  else{const x=ss.filter(s=>s[0]<st+n&&s[1]>st-3*QD);lbuf.fill(0,st,st+n);for(const s of x)lbuf.fill(0,s[0],s[1]);chargeDirect(x,lbuf,capVan(s,c));for(let q=0;q<n;q++)a[q]+=lbuf[st+q]}}
 return a}
/* Een openbare laadpaal heeft twee laadpunten op één aansluiting van 3x25 A. Samen kunnen ze dus 17,25 kW leveren, niet 2 x 11 kW.
   Het vijfde veld van een sessie is het nummer van de paal binnen het object (-1: geen gedeelde aansluiting). De sessies staan op volgorde van
   laadpunt: het eerste laadpunt van een paal krijgt zijn vermogen, het tweede wat er over is, en laadt dan langer door. */
const PAAL_KW=3*230*25/1000,pbuf=new Float32Array(35040),lbuf=new Float32Array(35040);
function chargeDirect(ss,arr,capFn){let van=0,nr=-1;const wis=t=>{for(let k=van;k<t;k++)pbuf.fill(0,ss[k][0],ss[k][1]);van=t};
 for(let k=0;k<ss.length;k++){let[aq,dq,e,kw,paal]=ss[k];if(paal!==nr){wis(k);nr=paal}
  for(let q=aq;q<dq&&e>1e-9;q++){let p=capFn?capFn(q,kw):kw;if(paal>=0)p=Math.min(p,PAAL_KW-pbuf[q]);const add=Math.min(e,p*DT);arr[q]+=add/DT;if(paal>=0)pbuf[q]+=add/DT;e-=add}}
 wis(ss.length)}
// valley filling: neem steeds het kwartier met de laagste buurtbelasting (bij gelijke stand het vroegste). Een sessie heeft
// maar enkele kwartieren nodig, dus telkens het minimum zoeken is sneller dan alles sorteren
const gebruikt=new Uint8Array(400);
function chargeValley(s,put,L,U){const[aq,dq,e0,kw]=s,n=dq-aq;let e=e0;gebruikt.fill(0,0,n);
 for(let k=0;k<n&&e>1e-9;k++){let b=-1,m=Infinity;for(let i=0;i<n;i++)if(!gebruikt[i]&&L[aq+i]<m){m=L[aq+i];b=i}if(b<0)break;
  gebruikt[b]=1;const add=Math.min(e,(U?Math.min(kw,PAAL_KW-U[aq+b]):kw)*DT);if(add<=0)continue;if(U)U[aq+b]+=add/DT;put(aq+b,add/DT);L[aq+b]+=add/DT;e-=add}}
function battery(b,L){
 const kwh=Math.max(1,+b.kwh),pmax=Math.max(0,+b.kw),smin=kwh*.1,smax=kwh*.9,E=.96,out=new Float32Array(Q);
 const doel=+b.doel>0?+b.doel:(state.trafo||400)*.9,chg=doel*.8;let soc=kwh*.5;
 let dm=null;if(b.bstrat==='prijs'){dm=new Float32Array(DAYS);for(let d=0;d<DAYS;d++){let s=0;for(let q=0;q<QD;q++)s+=P.prijs[d*QD+q];dm[d]=s/QD}}
 for(let q=0;q<Q;q++){let p=0;const l=L[q];
  if(b.bstrat==='piek'){if(l>doel)p=-(l-doel);else if(l<chg)p=Math.min(pmax,chg-l)}
  else if(b.bstrat==='zon')p=-l;
  else{const pr=P.prijs[q],m=dm[Math.floor(q/QD)];p=pr<m?pmax:pr>m?-pmax:0}
  p=clamp(p,-pmax,pmax);
  if(p>0){p=Math.max(0,Math.min(p,(smax-soc)/(DT*E)));soc+=p*DT*E}else if(p<0){p=Math.min(0,Math.max(p,-(soc-smin)*E/DT));soc+=p*DT/E}
  out[q]=p;L[q]+=p}
 return out}

// laagste doelvermogen waaronder de batterij de belasting het hele jaar houdt (halveren; elke stap is een doorgerekend jaar)
function besteDoel(b,L){let hi=maxOf(L),lo=0;for(let k=0;k<13&&hi-lo>.5;k++){const d=(hi+lo)/2,X=L.slice();battery({...b,doel:d},X);if(maxOf(X)<=d+.5)hi=d;else lo=d}return Math.max(1,hi)}

/* ---------- state ---------- */
const SAMPLE=()=>{let id=0;const mk=(type,i,j,x)=>Object.assign({id:++id,type,i,j,name:TYPES[type].l},TYPES[type].d,x);
 return{v:2,n:8,trafo:630,strat:'ongestuurd',nbkw:4,objs:[
  mk('rij',1,1,{name:'Rij Lindelaan',label:'C',verw:'gas',lp:2}),mk('rij',2,1,{name:'Rij Lindelaan oost',label:'B',verw:'hybride',pv:18,lp:3}),
  mk('rij',3,1,{name:'Nieuwbouw De Hof',aantal:8,m2:120,label:'A+',verw:'wp_lucht',pv:32,lp:5}),
  mk('vrij',5,1,{name:'Villa Parkzicht'}),mk('vrij',6,1,{name:'Boerderij',label:'D',verw:'gas',pv:0,m2:200}),
  mk('app',1,4,{name:'Flat Merelhof',label:'B',verw:'warmtenet',pv:20}),mk('app',2,4,{name:'Woontoren Kade',aantal:32,label:'A',verw:'wp_bodem',pv:30,lp:8}),
  mk('rij',3,6,{name:'Arbeidershuisjes',aantal:5,m2:85,label:'EFG',verw:'gas'}),
  mk('winkel',5,4,{name:'Supermarkt'}),mk('kantoor',6,4,{name:'Kantoor Stationsplein'}),mk('kantoor',6,6,{name:'Basisschool De Linde',func:'onderwijs',m2:1800,label:'C',verw:'gas',pv:40,lp:3}),
  mk('fabriek',5,6,{name:'Werkplaats Noord'}),mk('laadplein',2,6,{name:'Laadplein Marktveld'})]}};
const KEY='buurtlab-v2';
/* o.wf schaalt de warmtevraag per label naar het gasverbruik in de buurt. In een ontwerp zonder wm hoort die factor bij andere getallen per label.
   Hier gaat hij om, zo dat de gaswoningen samen evenveel warmte blijven vragen. */
function warmteOm(s){if(s.wm)return s;s.wm=1;const OUD={'A+':30,A:45,B:65,C:90,D:115,EFG:155},G={};
 for(const o of s.objs)if(o.wf>0&&OUD[o.label]){const g=G[o.wf]=G[o.wf]||[0,0],n=o.m2*o.aantal*((o.verw0||o.verw)==='gas'?1:1e-6);g[0]+=OUD[o.label]*n;g[1]+=SPEC[klas(o)]*n}
 for(const o of s.objs){const g=G[o.wf];if(g)o.wf=Math.round(o.wf*g[0]/g[1]*1000)/1000}return s}
let state;try{state=JSON.parse(localStorage.getItem(KEY))}catch(e){}
// in een ontwerp met een deel slimme laders zonder soort hoort netbewust
function laadOm(s){if(s.ths>0&&!s.thst)s.thst='netbewust';return s}
state=state&&state.v===2&&Array.isArray(state.objs)?laadOm(warmteOm(state)):{...SAMPLE(),wm:1};
let sel=null,selT=null,tool=null,moving=false,cmode='normaal',R=null;
const TCOL=['#1f5eff','#de5129','#2a9d4b','#8e44d6','#e0a400','#0f9fb5','#c2185b','#795548','#3f51b5','#7cb342','#ff7043','#26a69a'];
const trafos=()=>state.trafos||[],tById=id=>trafos().find(t=>t.id===id),tCol=t=>TCOL[trafos().indexOf(t)%TCOL.length];
const hist=[JSON.stringify(state)];
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(state))}catch(e){}};
function commit(){const j=JSON.stringify(state);if(hist[hist.length-1]!==j){hist.push(j);if(hist.length>40)hist.shift()}save()}
const GEO=()=>state&&state.geo&&window.BuurtGeo?BuurtGeo:null,GMAX=700,NMAX=()=>state&&state.geo?GMAX:28; // GMAX: 700 vakken van 12 m = 8,4 km, genoeg voor vrijwel alle buurten
const byId=id=>state.objs.find(o=>o.id===id);
const occ=(i,j)=>state.objs.find(o=>o.i===i&&o.j===j);
let N=clamp(+state.n||8,4,NMAX());const TILE=12,pos=k=>(k-(N-1)/2)*TILE;
function setState(s,push=true){if(TL.aan)tlUit();state=s;state.wm=1;N=clamp(+state.n||8,4,NMAX());sel=null;selT=null;if(push)zicht.d=null;if(GEO())BuurtGeo.setN(N);syncControls();buildGround();rebuildAll();renderName();renderEditor();if(push)commit();recompute()}
function renderName(){$('#bmap').hidden=!GEO();renderScen();const b=state.buurt;$('#bchip').textContent=b?b.naam+', '+b.gemeente:state.objs.length?'Eigen ontwerp':'';$('#bname').textContent=b&&b.msr?`${b.naam}, ${b.gemeente}. Alle gebouwen die het model aan dit station hangt (${state.objs.length} blokken, ${b.codes.length>1?b.codes.length+' buurten':'1 buurt'}).`:b?`${b.naam}, ${b.gemeente} (${b.code}). ${nf.format(b.vbo)} verblijfsobjecten uit de BAG, samengevoegd tot ${state.objs.length} blokken.`:'Ontwerp een buurt of importeer een bestaande, en zie de piekvraag op het net per kwartier.';
 const g=state.grid,gi=$('#grid-info'),T=trafos().filter(t=>t.id!==NIEUW),on=T.filter(t=>!t.cap&&/kabelkaart/.test(t.src)).length;gi.hidden=b&&b.msr?!on:!g&&!on;$('#i-grid').hidden=gi.hidden;if(b&&b.msr){gi.textContent=`Dit station staat niet in de lijst van Liander. De capaciteit is onbekend; er is gerekend met ${CAP_ONB} kW.`;return}
 gi.textContent=(g?`Liander: ${g[0]} trafo's binnen de buurtgrens · capaciteit ${nf.format(g[1])} kW · NBL-limiet ${nf.format(g[2])} kW · som van de pieken ${nf.format(g[3])} kW.`:'')+(T.length?` In het model: ${T.length} trafo's die gebouwen in deze buurt voeden; sommige staan net buiten de grens.`:'')+(on?` ${on} daarvan ${on>1?'staan':'staat'} niet in de lijst van Liander en ${on>1?'tellen':'telt'} mee met ${CAP_ONB} kW${on>1?' per stuk':''}.`:'')}
function syncControls(){$('#trafo').value=state.trafo;$('#strat').value=state.strat||'ongestuurd';$('#nbkw').value=state.nbkw??4;$('#ths').value=thsNu();$('#ths-o').textContent=thsNu()+'%';$('#thst').value=slimKeus();$('#thst-w').hidden=!(thsNu()>0);$('#nb-wrap').hidden=state.strat!=='netbewust'&&!(thsNu()>0&&slimKeus()==='netbewust');$('#strat-note').textContent=SNOTE[state.strat||'ongestuurd']}

/* ---------- results ---------- */
/* De profielen zijn gemiddelden van veel aansluitingen. Bij weinig aansluitingen valt de echte piek hoger uit. V = jaarverbruik in kWh
   voor basis en warmte. Verwacht: aangevuld tot de gemeten piek van groepen huishoudens, 0,00022·V + 0,055·√V (64 woningen, Zonnedael,
   Liander 2013), plus 2% verlies in kabels en trafo. De reeks zelf piekt bij woningen op 0,00025·V, vandaar de aftrek van 0,0000318·V.
   Planning: een toeslag die zo gekozen is dat de uitkomst past bij de pieken die Liander zelf per station berekent, en nooit lager dan verwacht. */
const VERLIES=1.02,CPLAN=.04; // geijkt op 27.477 stations van Liander in 141 gemeenten
const toeval=V=>Math.max(0,.055*Math.sqrt(V)-.0000318*V),verwacht=(pk,V)=>(pk+toeval(V))*VERLIES,planning=(pk,V)=>Math.max(pk+CPLAN*Math.sqrt(V),verwacht(pk,V));
const nbCap=()=>{const nb=+state.nbkw||0;return(q,kw)=>{const h=(q%QD)>>2;return h>=16&&h<21?Math.min(kw,nb):kw}};
/* Rekenwaarde: wat het net moet aankunnen. Dezelfde gebouwen, profielen en hetzelfde jaar als de gewone berekening, met twee verschillen.
   - Toeval: elke klant wijkt af van het gemiddelde. De spreiding per kwartier komt uit metingen van 64 huishoudens (Zonnedael, Liander 2013) en voor
     kleine bedrijven uit nagemaakte profielen van Liander-klanten (GLASS, TU Delft en Alliander), zie tools/spreiding.py. Naar ANDES en Gaia.
   - Kou: in de week van 10 tot en met 16 februari is het dag en nacht -10 °C, en alle warmtepompen draaien tegelijk. Zo rekent Liander op het laagspanningsnet
     ook (Investeringsplan 2026, warmteverlies volgens ISSO 51). Laden, zon en batterij zijn dezelfde reeksen als in de gewone berekening.
   De kans dat de piek in een jaar hoger uitkomt, is 5%. Net als bij de verwachte piek zit er 2% netverlies in. */
let SPR=null,rwAan=false,rwR=null;
const KOUD=-10,BINNEN=20,KANS=Math.log(.95),KW0=40*QD,KW1=47*QD; // 10 t/m 16 februari 2025
async function laadSpr(){const ok=r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r},[meta,buf]=await Promise.all([fetch('profielen/spreiding.json?v=2').then(ok).then(r=>r.json()),fetch('profielen/spreiding.bin?v=2').then(ok).then(r=>r.arrayBuffer())]),U=new Uint16Array(buf),K={};
 meta.cols.forEach((c,k)=>{const a=K[c.n]=new Float32Array(Q),sc=(c.hi-c.lo)/65535;for(let q=0;q<Q;q++)a[q]=((c.lo+U[k*Q+q]*sc)/8760)**2});K.datacenter=new Float32Array(Q);SPR=K}
/* Kwadraatsom per functie. De spreiding van een groep is de wortel uit de som van de kwadraten van de losse klanten: elke woning, en per 40 MWh een klein
   bedrijf. Grote aansluitingen krijgen geen toeval. Hun verbruik is geschat, waarschijnlijk te hoog, en met toeval erbij zou een trafo met vooral
   bedrijven op 1,7 keer de piek van Liander uitkomen. Klein is o.pf = 0 (register), en in een eigen ontwerp hooguit 100 MWh per jaar. */
function klantSom(objs){const G={};for(const o of objs){const w=TYPES[o.type].cat==='w';if(!w&&TYPES[o.type].cat!=='u')continue;const[,u,k]=termen(o)[0],E=k*8760,f=u.slice(2);
  if(w||o.pf===0||o.pf==null&&E<=1e5)G[f]=(G[f]||0)+E*(w?E/Math.max(1,o.aantal):Math.min(E,4e4))}return G}
/* Extra stroom voor warmte in de koude week: het warmteverlies bij 20 °C binnen en -10 °C buiten, zonder nachtverlaging en zonder warmte van zon, mensen
   en apparaten, met de COP van -10 °C. Het verlies per graad volgt uit de warmtevraag per jaar (graaduren onder de stookgrens). */
function koudeWeek(objs,rest){const C=new Map();for(const o of objs)for(const[,u,c]of termen(o))if(u[0]==='h'||u==='v')C.set(u,(C.get(u)||0)+c);
 for(const[u,c]of C){const[,a,l,f]=u.split('|'),v=unit(u);if(u==='v'){for(let q=KW0;q<KW1;q++)rest[q]+=c*(acN*acUur(q)*(AC_STOOK-KOUD)-v[q]);continue}
  const w=warmte(f,l),kw=elek(a,LF[l],.6*w.top,(BINNEN-KOUD)/w.som,KOUD);for(let q=KW0;q<KW1;q++)rest[q]+=c*(kw-v[q])}}
const lnPhi=z=>{const t=1/(1+.2316419*Math.abs(z)),p=.39894228*Math.exp(-z*z/2)*t*(.31938153+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));return Math.log(Math.max(1e-300,z>0?1-p:p))};
/* Het verbruik van een groep klanten in een kwartier volgt bij benadering een gammaverdeling (nooit negatief, scheef bij weinig klanten), hier via
   Wilson-Hilferty omgezet naar een normale verdeling. lo en hi: 5 en 95% per kwartier. pk: de waarde waar met 95% kans geen enkel kwartier van het jaar
   boven komt. Zakelijke klanten wijken dagen achtereen op dezelfde manier af; zes van hun kwartieren tellen als één (LZ).
   Klopt voor woningen binnen 1 tot 3% met echt trekken, zie de verantwoording. */
const LZ=6;
function rekenReeks(objs,D,band){const F=()=>new Float32Array(Q),b=D.base,v=F(),z=F(),rest=F(),lo=band&&F(),hi=band&&F(),G=klantSom(objs);
 for(const f in G){const s=SPR[f],e2=G[f],zk=f!=='woon';for(let q=0;q<Q;q++){const w=e2*s[q];v[q]+=w;if(zk)z[q]+=w}}
 for(let q=0;q<Q;q++)rest[q]=D.heat[q]+D.ev[q]-D.pv[q]+D.bat[q];koudeWeek(objs,rest);
 let mx=-Infinity,mn=Infinity,top=-Infinity,pki=0;const u=F(),N=new Uint32Array(512);
 for(let q=0;q<Q;q++){const r=rest[q],m=b[q],s=Math.sqrt(v[q]);u[q]=r+m+3*s;if(u[q]>mx)mx=u[q];if(u[q]<mn)mn=u[q];if(r+m>top){top=r+m;pki=q}
  if(band){const c=s>0?3*m/s:1e9,a=1-1/(c*c);lo[q]=r+m*Math.max(0,a-1.645/c)**3;hi[q]=r+m*(a+1.645/c)**3}}
 if(!(top>0))return{lo,hi,pk:0,pki};
 // alleen de ongeveer 1.500 kwartieren die ertoe doen
 const st=(mx-mn)/511||1;for(let q=0;q<Q;q++)N[(u[q]-mn)/st|0]++;let g=511,n=0;while(g>0&&(n+=N[g])<1500)g--;
 const A=[];for(let q=0;q<Q;q++)if(v[q]>0&&((u[q]-mn)/st|0)>=g){const c=3*b[q]/Math.sqrt(v[q]);A.push([q,rest[q],b[q],1-1/(c*c),c,LZ**(-z[q]/v[q])])}
 let x0=top,x1=mx+7*(mx-top)/3+1e-6,x=top;if(A.length)for(let i=0;i<20;i++){x=(x0+x1)/2;let f=0;for(const[,r,m,a,c,w]of A)f+=w*lnPhi((Math.cbrt(Math.max(0,x-r)/m)-a)*c);if(f<KANS)x0=x;else x1=x}
 let hoog=0;for(const[q,r,m,a,c,w]of A){const f=-w*lnPhi((Math.cbrt(Math.max(0,x-r)/m)-a)*c);if(f>hoog){hoog=f;pki=q}}return{lo,hi,pk:x*VERLIES,pki}}
// objecten op het laagspanningsnet van de buurt, of van één trafo ('' = zonder trafo)
const klantObjs=id=>state.objs.filter(o=>!R.per[o.id].klant&&(id===undefined||((tById(o.msr)||{}).id||'')===id));
// rekenwaarde per trafo voor de tabel, en de reeks van wat in de grafiek staat (onthouden tot er iets verandert)
function rekenTabel(){for(const r of R.TR){const k=rekenReeks(klantObjs(r.t.id),r.D);r.rw={pk:k.pk,pki:k.pki}}}
function rekenNu(){const id=selT||undefined;if(!rwR||rwR.R!==R||rwR.id!==id){const r=id&&R.TR.find(x=>x.t.id===id);rwR={R,id,k:rekenReeks(klantObjs(id),r?r.D:R,true)}}return rwR.k}
let somT;
function recompute(){
 if(!P)return;clearTimeout(somT);
 const F=()=>new Float32Array(Q),T={base:F(),heat:F(),ev:F(),pv:F(),bat:F()},objs=state.objs,hasT=trafos().length>0;
 const mkG=t=>({t,b:F(),h:F(),p:F(),e:F(),bt:F(),c:new Map(),no:0,nw:0}),G={},un=mkG({id:'',name:'Niet toegewezen',cap:0}),KL=mkG({id:'k'}),kset=new Set(objs.filter(klant).map(o=>o.id));if(hasT)for(const t of trafos())G[t.id]=mkG(t);
 const grp=o=>kset.has(o.id)?KL:G[o.msr]||un,all=[...Object.values(G),un],alk=[...all,KL],st=state.strat||'ongestuurd',tst=slimKeus();
 // 1. basis, warmte en zon: coëfficiënten per trafo optellen, dan pas de reeksen
 for(const o of objs){const g=grp(o);g.no++;if(TYPES[o.type].cat==='w')g.nw+=o.aantal;for(const[k,u,c]of termen(o)){const x=g.c.get(u);if(x)x[1]+=c;else g.c.set(u,[k,c])}}
 for(const g of alk)for(const[u,[k,c]]of g.c){const a=g[k],v=unit(u);for(let q=0;q<Q;q++)a[q]+=c*v[q]}
 const M=KL.no&&state.buurt&&!state.buurt.msr&&state.buurt.gv||null;if(M)klantReeks(M,KL,objs,kset);
 for(const g of all){if(!g.no)continue;const{b,h,p}=g;for(let q=0;q<Q;q++){T.base[q]+=b[q];T.heat[q]+=h[q];T.pv[q]+=p[q]}}
 const L0=F();for(let q=0;q<Q;q++)L0[q]=T.base[q]+T.heat[q]-T.pv[q];
 // 2. laden
 SES2=new Map();const evo=objs.filter(o=>o.lp>0),evRef=F(),dyn=new Map(),bat=new Map(),ctx={st,tst,slim:slimDeel(evo,st,tst),capFn:nbCap(),dyn,bat,nb:+state.nbkw||0};for(const o of evo){const l=sessies(o);if(!kset.has(o.id))chargeDirect(l,evRef)}SES=SES2;SES2=null;
 // eerst alles wat niet op de belasting reageert, daarna de dynamische sessies op wat er dan ligt
 const DS=[];for(const g of alk)g.k={};for(const o of evo){const g=grp(o);for(const[s,ss,n]of laadDelen(o,ctx)){if(ECOL[s])g.k[s]=(g.k[s]||0)+n*o.evkwh/8760;else if(s==='dynamisch'){dyn.set(o.id,[]);for(const x of ss)DS.push([x,o])}else chargeDirect(ss,g.e,capVan(s,ctx))}}
 for(const g of alk)for(const s in g.k){const k=g.k[s],v=P[ECOL[s]];for(let q=0;q<Q;q++)g.e[q]+=k*v[q]}
 if(DS.length){DS.sort((a,b)=>a[0][0]-b[0][0]);const L=L0.slice(),LK=KL.b.map((v,q)=>v+KL.h[q]-KL.p[q]+KL.e[q]),PU=new Map();for(const g of all)if(g.no)for(let q=0;q<Q;q++)L[q]+=g.e[q]; // PU: belasting per laadpaal
  for(const[s,o]of DS){const e=grp(o).e,d=dyn.get(o.id),pn=s[4]<0?null:o.id+'|'+s[4];if(pn&&!PU.has(pn))PU.set(pn,F());chargeValley(s,(q,p)=>{e[q]+=p;d.push(q,p)},kset.has(o.id)?LK:L,pn&&PU.get(pn))}}
 for(const g of all)if(g.no)for(let q=0;q<Q;q++)T.ev[q]+=g.e[q];
 const L=F();for(let q=0;q<Q;q++)L[q]=L0[q]+T.ev[q];
 // 3. batterijen
 let bdoel=0;for(const o of objs)if(o.type==='batterij'){let b=o;if(o.bb&&o.bstrat==='piek'&&!(+o.doel>0)){b={...o,doel:besteDoel(o,L)};bdoel=b.doel}const a=battery(b,L),g=grp(o);bat.set(o.id,a);for(let q=0;q<Q;q++){g.bt[q]+=a[q];T.bat[q]+=a[q]}}
 // 4. kengetallen
 let pk=0,pki=0,mn=0,yr=0,refPk=0,V=0;const ref=F();
 for(let q=0;q<Q;q++){const v=L[q];V+=(T.base[q]+T.heat[q])*DT;if(v>pk){pk=v;pki=q}if(v<mn)mn=v;if(v>0)yr+=v*DT;ref[q]=L0[q]+evRef[q];if(ref[q]>refPk)refPk=ref[q]}
 const sorted=L.slice().sort().reverse(),sref=ref.slice().sort().reverse(),tr=state.trafo||400;let above=0,aboveT=0;for(const v of L){if(v>tr)above++;else if(-v>tr)aboveT++}
 const TR=[],per={};
 let kpk=0,kex=0,met=null;if(KL.no){const kl=F(),net=F();let m=0,mi=0;for(let q=0;q<Q;q++){kl[q]=KL.b[q]+KL.h[q]+KL.e[q];const v=kl[q]-KL.p[q];if(v>kpk)kpk=v;if(-v>kex)kex=-v;net[q]=L[q]+v;if(net[q]>m){m=net[q];mi=q}}
  met={D:{...T,kl,klp:KL.p,net},pk:m,pki:mi}} // de buurt met de grote klanten erbij, voor de grafiek
 for(const o of objs)per[o.id]={atPk:objAt(o,pki,ctx),klant:kset.has(o.id)};
 if(hasT)for(const g of all){if(g===un&&!g.no)continue;const n=F(),{b,h,e,p,bt}=g;let m=0,pi=0,ex=0,V=0;
  for(let q=0;q<Q;q++){const v=b[q]+h[q]-p[q]+e[q]+bt[q];n[q]=v;V+=(b[q]+h[q])*DT;if(v>m){m=v;pi=q}if(-v>ex)ex=-v}
  const plan=planning(m,V);TR.push({t:g.t,pk:m,vpk:verwacht(m,V),plan,ex,mx:Math.max(plan,ex),pki:pi,no:g.no,nw:g.nw,D:{base:b,heat:h,ev:e,pv:p,bat:bt,net:n}})}
 R={...T,TR,klanten:{n:KL.no,pk:kpk,ex:kex,met,M},net:L,ref,pk,pki,V,vpk:verwacht(pk,V),vref:verwacht(refPk,V),exp:Math.max(0,-mn),yr,sorted,sref,per,ctx,sumPk:null,above,aboveT,trafo:tr,refPk,bdoel};
 if(rwAan)rekenTabel();TL.wacht=true;
 renderKpi();drawWeek();drawLdc();renderWho();renderTrafos();if(state.buurt){renderMix();renderAirco()}renderBat();tint();if(sel)renderEditor(true);else if(selT)renderEditor();
 TL.wacht=false;if(TL.aan)tlNieuw();somT=setTimeout(()=>vulSom(R,0,0),60)}
// netto vermogen van één gebouw op kwartier i
function objAt(o,i,c){let v=0;for(const[k,u,f]of termen(o))v+=(k==='p'?-f:f)*unit(u)[i];
 if(o.lp>0)v+=laadReeks(o,c,[0],i,1)[0];
 const b=c.bat.get(o.id);return b?v+b[i]:v}
// eigen piek, afname en teruglevering van één gebouw; pas berekend als ze nodig zijn en onthouden tot het gebouw verandert
let OST=new Map();const obuf=new Float32Array(35040);
function objStat(o,res=R){const p=res.per[o.id],c=res.ctx;if(!p||p.pk!==undefined)return p;
 const vast=!(o.type==='batterij'||o.lp>0&&c.dyn.has(o.id)),S=c.slim.get(o.id),key=vast?JSON.stringify([termen(o),o.lp>0?[sesKey(o),c.st,c.nb,S?[c.tst,...S]:0]:0]):null,h=key&&OST.get(key);if(h)return Object.assign(p,h);
 const a=obuf.fill(0);for(const[k,u,f]of termen(o)){const w=unit(u),g=k==='p'?-f:f;for(let q=0;q<Q;q++)a[q]+=g*w[q]}
 if(o.lp>0)laadReeks(o,c,a,0,Q);
 const b=c.bat.get(o.id);if(b)for(let q=0;q<Q;q++)a[q]+=b[q];
 let pk=0,yr=0,ex=0;for(let q=0;q<Q;q++){const v=a[q];if(v>pk)pk=v;if(v>0)yr+=v*DT;else ex-=v*DT}
 const w={pk,yr,ex};if(key){if(OST.size>4000)OST=new Map();OST.set(key,w)}return Object.assign(p,w)}
// som van de objectpieken (gelijktijdigheid) op de achtergrond, in stukjes van ~10 ms
function vulSom(res,k,s){if(res!==R)return;const t0=performance.now(),O=state.objs;while(k<O.length&&performance.now()-t0<10){const p=objStat(O[k],res);if(p&&!p.klant)s+=p.pk;k++}
 if(k<O.length){somT=setTimeout(()=>vulSom(res,k,s),0);return}res.sumPk=s;toonSom()}
function toonSom(){$('#k-gf').textContent=R.sumPk==null?'…':R.sumPk?nf1.format(R.pk/R.sumPk*100)+'%':'–';const e=$('#som-pk');if(e)e.textContent=R.sumPk==null?'…':nf.format(R.sumPk)}
let rt;const schedule=()=>{clearTimeout(rt);rt=setTimeout(recompute,150)};

function renderKpi(){
 const terug=R.exp>R.vpk,load=Math.max(R.vpk,R.exp)/R.trafo*100,steer=Math.abs(R.refPk-R.pk)>.5,tv=Math.round(toeval(R.V));
 $('#k-peak').textContent=nf.format(R.vpk);
 $('#k-delta').innerHTML=steer?`Zonder sturing ${nf.format(R.vref)} kW: <b>${R.vpk<R.vref?'−':'+'}${nf.format(Math.abs(R.vref-R.vpk))} kW</b> (${nf1.format((R.vpk/R.vref-1)*100)}%)`:'';
 $('#k-opb').textContent=R.pk>0?`Kwartierreeks ${nf.format(R.pk)} kW${tv?` + ${nf.format(tv)} kW toeslag voor toeval`:''} + 2% netverlies`:'';
 $('#k-when').textContent=R.pk>0?'op '+when(R.pki)+' · '+nf1.format(P.temp[R.pki])+' °C in De Bilt':'Nog geen afname';
 $('#k-bar').style.width=Math.min(100,load)+'%';$('#meter').classList.toggle('over',load>100);
 $('#k-load').innerHTML='<b>'+nf.format(load)+'%</b> van de capaciteit'+(terug?' (door teruglevering)':'');
 $('#k-yr').textContent=nf.format(R.yr/1000)+' MWh';
 $('#ths-note').textContent=slimTekst();
 for(const x of['#k-rw','#k-rw-t'])$(x).hidden=!rwAan;if(rwAan)$('#k-rw').textContent=nf.format((selT?rekenReeks(klantObjs(),R):rekenNu()).pk)+' kW';
 $('#k-exp').textContent=nf.format(R.exp)+' kW';
 $('#k-hrs').textContent=nf.format(R.above+R.aboveT)+' ('+nf1.format((R.above+R.aboveT)/4)+' uur'+(R.aboveT?', waarvan '+nf1.format(R.aboveT/4)+' door teruglevering':'')+')';
 toonSom();klantUitleg();
 $('#k-kl').textContent=R.klanten.n?nf.format(R.klanten.n)+(R.klanten.n>1?' gebouwen':' gebouw')+' · piek '+nf.format(R.klanten.pk)+' kW'+(R.klanten.ex>=.5?', terug '+nf.format(R.klanten.ex)+' kW':''):'geen';
 let w=0,l=0;for(const o of state.objs){if(TYPES[o.type].cat==='w')w+=o.aantal;l+=o.lp||0}
 $('#k-cnt').textContent=nf.format(w)+' / '+nf.format(l);
 $('#t-ldc').textContent=R.above?nf1.format(R.above/4)+' uur afname boven de capaciteit'+(R.aboveT?' en '+nf1.format(R.aboveT/4)+' uur teruglevering erboven':''):R.aboveT?nf1.format(R.aboveT/4)+' uur teruglevering boven de capaciteit':'Jaarduurkromme: binnen de capaciteit'}

/* ---------- charts ---------- */
const nice=r=>{const p=Math.pow(10,Math.floor(Math.log10(r||1))),f=r/p;return(f<1.5?1:f<3?2:f<7?5:10)*p};
function axisY(y,lo,hi,W,m){const st=nice((hi-lo)/4);let s='';for(let v=Math.ceil(lo/st)*st;v<=hi+1e-9;v+=st){const yy=y(v);s+=`<line x1="${m.l}" x2="${W-m.r}" y1="${yy}" y2="${yy}" stroke="var(--line)"/><text x="${m.l-6}" y="${yy+4}" text-anchor="end" font-size="12" fill="var(--mute)">${nf.format(Math.abs(v)<1e-9?0:v)}</text>`}return s}
function hline(y,v,W,m,col,lab,dy){return`<line x1="${m.l}" x2="${W-m.r}" y1="${y(v)}" y2="${y(v)}" stroke="${col}" stroke-width="1.5" stroke-dasharray="6 4"/><text x="${W-m.r-4}" y="${y(v)+(dy||-6)}" text-anchor="end" font-size="12" fill="${col}" stroke="var(--bg)" stroke-width="3" paint-order="stroke">${lab}</text>`}
// belastinggrafiek: D = {base,heat,ev,pv,bat,net[,ref]} als kwartierreeksen; st = eerste kwartier, nd = aantal dagen; o = {cap,nbl,meas}
function belastingSvg(box,st,nd,D,o){const s=box.querySelector('svg'),W=box.clientWidth,Hh=box.clientHeight;if(!W)return;
 const n=nd*QD,m={l:52,r:12,t:16,b:28},cap=o.cap||0,nbl=o.nbl||0;let hi=Math.max(cap,nbl,o.meas||0,o.rw?o.rw.pk:0,1)*1.08,lo=0;
 for(let k=0;k<n;k++){const i=st+k;hi=Math.max(hi,D.base[i]+D.heat[i]+D.ev[i]+Math.max(0,D.bat[i])+(D.kl?D.kl[i]:0),D.ref?D.ref[i]:0,D.net[i],o.rw?o.rw.hi[i]:0);lo=Math.min(lo,-D.pv[i]+Math.min(0,D.bat[i])-(D.kl?D.klp[i]:0),D.net[i],o.rw?o.rw.lo[i]:0)}if(cap&&lo<-cap*.7)lo=Math.min(lo,-cap*1.08);
 const x=k=>m.l+(W-m.l-m.r)*k/(n-1),y=v=>m.t+(Hh-m.t-m.b)*(hi-v)/(hi-lo);
 const ks=[];for(let k=0;k<n;k++)ks.push(k); // elk kwartier, zodat geen piek wegvalt
 const area=(a,b,c)=>{let d='M';for(const k of ks)d+=x(k).toFixed(1)+','+y(b(k)).toFixed(1)+' ';for(let j=ks.length-1;j>=0;j--)d+='L'+x(ks[j]).toFixed(1)+','+y(a(ks[j])).toFixed(1)+' ';return`<path d="${d}Z" fill="${c}" opacity=".9"/>`};
 const B=k=>D.base[st+k],BH=k=>B(k)+D.heat[st+k],BHE=k=>BH(k)+D.ev[st+k],BHEB=k=>BHE(k)+Math.max(0,D.bat[st+k]),Z=()=>0,PV=k=>-D.pv[st+k],PVB=k=>PV(k)+Math.min(0,D.bat[st+k]);
 let g=axisY(y,lo,hi,W,m);
 // tijdas: uren bij één dag, anders dagen
 const as=(k,kt,t)=>{g+=`<line x1="${x(k)}" x2="${x(k)}" y1="${m.t}" y2="${Hh-m.b}" stroke="var(--line)" stroke-dasharray="2 3"/>`+(t===''?'':`<text x="${x(Math.min(kt,n-1))}" y="${Hh-8}" text-anchor="middle" font-size="12" fill="var(--mute)">${t}</text>`)},d0=Math.floor(st/QD),br=(W-m.l-m.r)/nd;
 if(nd===1){const u=W<520?6:3;for(let h=0;h<24;h+=u)as(h*4,h*4,h+':00')}
 else for(let d=0;d<nd;d++)as(d*QD,d*QD+QD/2,nd<=7?(W<520?WD[dow(d0+d)]:dayStr(d0+d,true)):d%Math.ceil(22/br)?'':dagVan(d0+d)[1]);
 g+=area(Z,B,'var(--base)')+area(B,BH,'var(--heat)')+area(BH,BHE,'var(--blue)')+area(BHE,BHEB,'var(--bat)')+area(PV,Z,'var(--pv)')+area(PVB,PV,'var(--bat)');
 if(D.kl)g+=area(BHEB,k=>BHEB(k)+D.kl[st+k],'var(--klant)')+area(k=>PVB(k)-D.klp[st+k],PVB,'var(--klant)');
 const line=(f,c,w,da)=>{let p='';for(const k of ks)p+=x(k).toFixed(1)+','+y(f(k)).toFixed(1)+' ';return`<polyline points="${p}" fill="none" stroke="${c}" stroke-width="${w}"${da?` stroke-dasharray="${da}"`:''}/>`};
 if(D.ref&&o.showRef)g+=line(k=>D.ref[st+k],'var(--mute)',1.3,'4 3');
 if(o.rw){const op=k=>o.rw.hi[st+k],a=Math.max(0,KW0-st),e=Math.min(n,KW1-st);g+=`<g opacity=".32">${area(k=>o.rw.lo[st+k],op,'var(--accent)')}</g>`+line(op,'var(--accent)',1.2);
  if(e>a)g+=`<line x1="${x(a)}" x2="${x(e)}" y1="${Hh-m.b-1}" y2="${Hh-m.b-1}" stroke="var(--blue)" stroke-width="3"/><text x="${x(e)-5}" y="${Hh-m.b-8}" text-anchor="end" font-size="12" fill="var(--ink)" stroke="var(--bg)" stroke-width="3" paint-order="stroke">rekenwaarde: week van ${String(KOUD).replace('-','−')} °C</text>`}
 g+=line(k=>D.net[st+k],'var(--ink)',1.6);
 if(o.rw&&o.rw.pk>0){const py=y(o.rw.pk),ny=o.pk>0&&x(o.pki-st)<m.l+260?Math.max(y(o.pk)-8,14):-99, // label op de eerste plek zonder lijn of ander label
  L=[cap,cap&&lo<-cap*.7?-cap:0,nbl,o.meas||0].filter(Boolean).map(y),vrij=t=>t>11&&Math.abs(t-ny)>15&&!L.some(l=>l>t-13&&l<t+5),ty=[py-6,py+15,py-22,py+31].find(vrij)??Math.max(py-6,12);
  g+=`<line x1="${m.l}" x2="${W-m.r}" y1="${py}" y2="${py}" stroke="var(--accent)" stroke-width="1.5" stroke-dasharray="2 3"/><text x="${m.l+6}" y="${ty}" font-size="12" fill="var(--ink)" stroke="var(--bg)" stroke-width="3" paint-order="stroke">rekenwaarde ${nf.format(o.rw.pk)} kW</text>`}
 if(cap)g+=hline(y,cap,W,m,'var(--bad)',`capaciteit ${nf.format(cap)} ${o.capUnit||'kVA'}`);
 if(cap&&lo<-cap*.7)g+=hline(y,-cap,W,m,'var(--bad)','capaciteit teruglevering',14);
 if(nbl&&Math.abs(nbl-cap)>cap*.03)g+=hline(y,nbl,W,m,'var(--nbl)',`NBL-limiet ${nf.format(nbl)} kW`,14);
 if(o.meas)g+=hline(y,o.meas,W,m,'var(--mute)',`piek volgens Liander ${nf.format(o.meas)} kW`,28);
 if(o.pk>0){const k=o.pki-st,px=x(k),py=y(o.pk);g+=`<circle cx="${px}" cy="${py}" r="5" fill="var(--accent)" stroke="var(--ink)" stroke-width="1.5"/><text x="${px+(px>W*.7?-9:9)}" y="${Math.max(py-8,14)}" text-anchor="${px>W*.7?'end':'start'}" font-size="13" font-weight="600" fill="var(--ink)">${nf.format(o.pk)} kW</text>`}
 g+=`<text x="${m.l}" y="11" font-size="12" fill="var(--mute)">kW</text>`;s.innerHTML=g}
/* De grafiek onder de kaart: de hele buurt, of de gekozen trafo. zicht.n = 'dag', 'week' of 'maand'; zicht.d = gekozen dag (0 = 1 januari),
   null = volg de piek, of met de rekenwaarde aan de dag van de rekenwaarde. Getoond wordt de dag zelf, de week van maandag t/m zondag of de kalendermaand waar die dag in valt. */
const zicht={n:'week',d:null};
const dagVan=d=>{let m=0;while(d>=MD[m]){d-=MD[m];m++}return[m,d+1]},maandStart=m=>MD.slice(0,m).reduce((a,b)=>a+b,0);
const isoVan=d=>{const[m,g]=dagVan(d);return`2025-${String(m+1).padStart(2,'0')}-${String(g).padStart(2,'0')}`};
let klAan=false; // grote klanten met een eigen trafo in de grafiek van de hele buurt
const bron=()=>{const r=selT&&R.TR.find(x=>x.t.id===selT);return r?{t:r.t,D:r.D,pk:r.pk,pki:r.pki}:klAan&&!TL.aan&&R.klanten.met?{...R.klanten.met,kl:1}:{D:R,pk:R.pk,pki:R.pki}};
const ankerDag=()=>zicht.d??Math.floor((rwAan&&rekenNu().pk>0?rekenNu():bron()).pki/QD); // met de rekenwaarde aan: de dag waarop die meestal optreedt
function periode(){const d=ankerDag();if(zicht.n==='dag')return[d,1];if(zicht.n==='week')return[clamp(d-dow(d),0,DAYS-7),7];const[m]=dagVan(d),a=maandStart(m);return[a,Math.min(MD[m],DAYS-a)]}
function drawWeek(){if(!R)return;const b=bron(),t=b.t,mt=state.buurt&&state.buurt.msr&&trafos()[0],[d,nd]=periode(),st=d*QD;let pk=0,pki=st;for(let q=st;q<st+nd*QD;q++)if(b.D.net[q]>pk){pk=b.D.net[q];pki=q}
 $('#g-rw').hidden=!rwAan;$('#g-net').textContent=rwAan?'Netto, jaar 2025':'Netto';const rw=rwAan?rekenNu():null;
 $('#t-week').textContent='Netbelasting '+(t?t.name:state.buurt&&state.buurt.msr?state.buurt.naam:'hele buurt')+(b.kl?' met grote klanten':'');$('#g-buurt').hidden=!t;$('#g-ref').hidden=!!t||!!b.kl;
 $('#g-kl-w').hidden=!!t||!R.klanten.n||TL.aan;$('#g-kl').setAttribute('aria-pressed',!!b.kl);$('#g-kll').hidden=!b.kl;
 $('#g-lab').textContent=(nd===1?dayStr(d):nd===7?dayStr(d)+' t/m '+dayStr(d+6):MNL[dagVan(d)[0]])+' 2025'+(pk>0?`. Hoogste in deze periode: ${nf.format(pk)} kW op ${when(pki)}`:'')+(b.pk>0&&b.pki!==pki?`. Jaarpiek: ${nf.format(b.pk)} kW op ${when(b.pki)}`:pk>0?' (jaarpiek)':'')+'.'+(rw&&rw.pk>0?` Rekenwaarde: ${nf.format(rw.pk)} kW, ${rw.pki>=KW0&&rw.pki<KW1?'in de koude week, ':''}meestal rond ${when(rw.pki)}.`:'');
 $('#g-datum').value=isoVan(ankerDag());for(const e of document.querySelectorAll('[data-zoom]'))e.setAttribute('aria-pressed',e.dataset.zoom===zicht.n);$('#g-prev').disabled=d<=0;$('#g-next').disabled=d+nd>=DAYS;
 belastingSvg($('#f-week'),st,nd,b.D,t?{cap:+t.cap||0,capUnit:'kW',nbl:+t.nbl||0,meas:+t.pk||0,pk,pki,rw}:b.kl?{pk,pki}:{cap:R.trafo,nbl:mt?+mt.nbl:state.grid?state.grid[2]:0,meas:mt?+mt.pk:0,pk,pki,rw,showRef:Math.abs(R.refPk-R.pk)>.5});if(TL.aan&&!TL.wacht)tlReeks()}
function blader(r){const[d,nd]=periode();zicht.d=clamp(r>0?d+nd:zicht.n==='maand'?d-1:d-nd,0,DAYS-1);drawWeek()}
$('#g-prev').onclick=()=>blader(-1);$('#g-next').onclick=()=>blader(1);$('#g-piek').onclick=()=>{zicht.d=null;drawWeek();if(TL.aan)tlNaar(bron().pki)};$('#g-buurt').onclick=()=>select(null);
$('#g-reken').onclick=async e=>{const b=e.currentTarget;if(!SPR){b.disabled=true;try{await laadSpr()}catch(x){b.textContent='Rekenwaarde laden lukt niet'}b.disabled=false;if(!SPR)return}
 rwAan=!rwAan;if(rwAan)klAan=false;b.setAttribute('aria-pressed',rwAan);if(!R)return;if(rwAan)rekenTabel();zicht.d=null;drawWeek();renderKpi();renderTrafos();if(selT)renderEditor()};
// de laag met grote klanten en de rekenwaarde gaan over verschillende netten, dus een van de twee
$('#g-kl').onclick=()=>{klAan=!klAan;zicht.d=null;if(klAan&&rwAan)$('#g-reken').click();else drawWeek()};
function klantUitleg(){const M=R.klanten.M,e=v=>v>=1e6?nf1.format(v/1e6)+' GWh':nf.format(v/1e3)+' MWh';
 $('#kl-uit').innerHTML=`<p>Klanten met een eigen trafo belasten de buurttrafo's niet. Ze tellen daarom niet mee in de netbelasting van de buurt. Met deze knop zie je ze er in het groen bij.</p>`+(M?
  `<p><b>Gemeten:</b> alle grote aansluitingen (meer dan 3x80 A) in deze buurt samen namen in een jaar ${e(M.k)} af, met een hoogste kwartier van ${nf.format(M.m)} kW.${M.t?` Ze leverden ${e(M.t)} terug.`:''} Dat volgt uit de Energiegebiedsprofielen van de netbeheerders (oktober 2025 tot en met september 2026), min de kleine aansluitingen. Wat grote aansluitingen aan een gewone buurttrafo gebruiken, is er in het groen af.</p>
  <p><b>Verloop:</b> het gemiddelde per maand, soort dag en uur. Een losse uitschieter zie je dus niet terug.</p><p><b>Per gebouw</b> is het verbruik een schatting. Opgeteld wijkt die af van de meting, want welk gebouw het verschil maakt, is niet bekend.</p>`
  :`<p>Hun verbruik is geschat per gebouw. Een gemeten totaal is er niet${state.buurt&&state.buurt.msr?' voor een los station':state.buurt?', of het gaat om te weinig bedrijven om het te laten zien':''}.</p>`)}
$('#g-datum').onchange=e=>{const v=e.target.value.match(/^2025-(\d\d)-(\d\d)$/);if(v)zicht.d=clamp(maandStart(v[1]-1)+ +v[2]-1,0,DAYS-1);drawWeek()};
for(const e of document.querySelectorAll('[data-zoom]'))e.onclick=()=>{zicht.n=e.dataset.zoom;drawWeek()};
// klik op een dag in de week of maand: zoom in op die dag
$('#f-week').onclick=e=>{if(!R||TL.aan||zicht.n==='dag')return;const r=$('#f-week').getBoundingClientRect(),[d,nd]=periode(),f=(e.clientX-r.left-52)/(r.width-64);if(f<0||f>1)return;zicht.d=clamp(d+Math.floor(f*nd),0,DAYS-1);zicht.n='dag';drawWeek()};
function drawLdc(){
 const box=$('#f-ldc'),s=box.querySelector('svg'),W=box.clientWidth,Hh=box.clientHeight;if(!R||!W)return;
 const m={l:52,r:12,t:16,b:28},hi=Math.max(R.sorted[0],R.sref[0],R.trafo*1.08,1),lo=Math.min(0,R.sorted[Q-1]);
 const x=h=>m.l+(W-m.l-m.r)*h/(Q-1),y=v=>m.t+(Hh-m.t-m.b)*(hi-v)/(hi-lo);
 let g=axisY(y,lo,hi,W,m);const stp=Math.max(1,Math.floor(Q/W));
 const pl=a=>{let p='';for(let h=0;h<Q;h+=stp)p+=x(h).toFixed(1)+','+y(a[h]).toFixed(1)+' ';return p+x(Q-1)+','+y(a[Q-1])};
 g+=`<path d="M${x(0)},${y(0)} L${pl(R.sorted).split(' ').join(' L')} L${x(Q-1)},${y(0)}Z" fill="var(--accent)" opacity=".28"/>`;
 if(Math.abs(R.refPk-R.pk)>.5)g+=`<polyline points="${pl(R.sref)}" fill="none" stroke="var(--mute)" stroke-width="1.3" stroke-dasharray="4 3"/>`;
 g+=`<polyline points="${pl(R.sorted)}" fill="none" stroke="var(--ink)" stroke-width="1.8"/>`+hline(y,R.trafo,W,m,'var(--bad)','',0);
 if(R.above){const xa=x(R.above);g+=`<line x1="${xa}" x2="${xa}" y1="${y(R.trafo)}" y2="${Hh-m.b}" stroke="var(--bad)"/><text x="${xa+6}" y="${y(R.trafo)+16}" font-size="12" fill="var(--bad)">${nf1.format(R.above/4)} uur</text>`}
 [0,2000,4000,6000,8760].forEach(h=>{if(W<420&&(h===2000||h===6000))return;g+=`<text x="${x(h*4)}" y="${Hh-8}" text-anchor="${h===0?'start':h===8760?'end':'middle'}" font-size="12" fill="var(--mute)">${nf.format(h)}</text>`});
 g+=`<text x="${m.l}" y="11" font-size="12" fill="var(--mute)">kW · uren per jaar →</text>`;s.innerHTML=g}
function renderWho(){
 const i=R.pki,rows=state.objs.filter(o=>!R.per[o.id].klant).map(o=>({o,v:R.per[o.id].atPk})).sort((a,b)=>b.v-a.v),mx=Math.max(1,...rows.map(r=>r.v));
 $('#who-sub').textContent=R.pk>0?'Netto bijdrage per object op '+when(R.pki)+'. Klik om aan te passen.':'';
 $('#contrib').innerHTML=rows.slice(0,10).map(r=>`<div class="cb" data-id="${r.o.id}" role="button" tabindex="0"><b>${esc(r.o.name)}</b><span class="tr"><i style="width:${Math.max(0,r.v/mx*100)}%"></i></span><em>${nf.format(r.v)} kW</em></div>`).join('')||'<p class="note">Nog geen gebouwen.</p>';
 const c=[['Basisverbruik',R.base[i],'var(--base)'],['Warmte en koeling',R.heat[i],'var(--heat)'],['Laden',R.ev[i],'var(--blue)'],['Batterij',R.bat[i],'var(--bat)'],['Zon',-R.pv[i],'var(--pv)']],cm=Math.max(1,...c.map(a=>Math.abs(a[1])));
 $('#comp').innerHTML=c.map(a=>`<div class="cb"><b>${a[0]}</b><span class="tr"><i style="width:${Math.abs(a[1])/cm*100}%;background:${a[2]}"></i></span><em>${nf.format(Math.round(a[1])||0)} kW</em></div>`).join('')+
  `<p class="note">Som van de losse pieken: <span id="som-pk">${R.sumPk==null?'…':nf.format(R.sumPk)}</span> kW. Buurtpiek: ${nf.format(R.pk)} kW.</p>`}

/* ---------- 3D ---------- */
const view=$('#view');let renderer,scene,camera,controls,ray,mouse,plots=[],groups={},ring,ghost,world,mats={},sunL,groundG,plotGeo;
// alleen tekenen als er iets verandert; schaduwen alleen opnieuw als de scène verandert
let vuil=0;const teken=scenes=>{vuil=2;if(scenes!==false&&renderer)renderer.shadowMap.needsUpdate=true};
for(const e of['click','input','change','keyup'])document.addEventListener(e,()=>setTimeout(teken,0),true);
// GPU-geheugen vrijgeven van wat uit beeld gaat (gedeelde materialen en plotGeo blijven)
function weg(g){if(!g)return;if(g.parent)g.parent.remove(g);const deel=new Set(Object.values(mats));
 g.traverse(o=>{if(o.geometry&&o.geometry!==plotGeo)o.geometry.dispose();if(o.isInstancedMesh)o.dispose();if(o.material&&!deel.has(o.material))o.material.dispose()})}
const isDark=()=>{const t=document.documentElement.dataset.theme;return t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches};
function initThree(){
 if(!window.THREE)throw new Error('geen three');
 renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(2,devicePixelRatio));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;
 view.appendChild(renderer.domElement);
 scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(38,1,1,1000);
 controls=new THREE.OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.maxPolarAngle=1.32;controls.minDistance=30;controls.addEventListener('change',()=>teken(false));renderer.domElement.addEventListener('webglcontextrestored',teken);
 scene.add(new THREE.HemisphereLight(0xffffff,0x8a9a7a,.75));
 sunL=new THREE.DirectionalLight(0xfff4e0,.9);sunL.castShadow=true;sunL.shadow.mapSize.set(2048,2048);sunL.shadow.camera.near=10;scene.add(sunL);
 const M=(c,o)=>new THREE.MeshStandardMaterial(Object.assign({color:c,roughness:.85,flatShading:true},o));
 mats={asph:M('#626a76'),plot:M('#9cc67a'),roof:M('#c65a3a'),roofG:M('#9ca5af'),pv:M('#1c2a4d',{roughness:.35,metalness:.3}),post:M('#1f5eff'),wp:M('#fbfbfb'),dark:M('#3a4250'),acc:M('#f35279'),glass:M('#7fa6d1',{roughness:.25,metalness:.35}),chim:M('#a5482f'),white:M('#f4f4f4'),bat:M('#7446c9'),brick:M('#b9775a'),geoBase:M('#b7bcae')};
 world=new THREE.Group();scene.add(world);
 ring=new THREE.Mesh(new THREE.RingGeometry(6.4,7.2,40),new THREE.MeshBasicMaterial({color:0xf5b700,side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.y=.35;ring.visible=false;scene.add(ring);
 ghost=new THREE.Mesh(new THREE.BoxGeometry(TILE-2.4,4,TILE-2.4),new THREE.MeshBasicMaterial({color:0xf5b700,transparent:true,opacity:.35}));ghost.visible=false;scene.add(ghost);
 ray=new THREE.Raycaster();mouse=new THREE.Vector2();buildGround();applyTheme();
 const ro=new ResizeObserver(()=>{const w=view.clientWidth,h=view.clientHeight;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();teken()});ro.observe(view);
 let down=null;const el=renderer.domElement;
 el.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY]});
 el.addEventListener('pointerup',e=>{if(down&&Math.hypot(e.clientX-down[0],e.clientY-down[1])<6)click(e);down=null});
 el.addEventListener('pointermove',hover);el.addEventListener('pointerleave',()=>{ghost.visible=false;$('#tl-tip').hidden=true;teken(false)});
 const loop=t=>{requestAnimationFrame(loop);controls.update();tlFrame(t||0);if(vuil>0){vuil--;renderer.render(scene,camera)}};requestAnimationFrame(loop)}
function buildGround(){if(!scene)return;teken();weg(groundG);groundG=new THREE.Group();plots=[];
 const g=new THREE.Mesh(new THREE.BoxGeometry(N*TILE+8,1,N*TILE+8),mats.asph);g.position.y=-.5;g.receiveShadow=true;groundG.add(g);
 plotGeo=plotGeo||new THREE.BoxGeometry(TILE-2,.3,TILE-2);
 if(GEO()){g.material=mats.geoBase;const pl=new THREE.Mesh(new THREE.PlaneGeometry(N*TILE+8,N*TILE+8).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({visible:false}));pl.position.y=.3;groundG.add(pl);plots.push(pl);BuurtGeo.drawGround(scene,groundG,isDark())}
 else for(let i=0;i<N;i++)for(let j=0;j<N;j++){const p=new THREE.Mesh(plotGeo,mats.plot);p.position.set(pos(i),.15,pos(j));p.receiveShadow=true;p.userData.tile={i,j};groundG.add(p);plots.push(p)}
 scene.add(groundG);const f=N/8,h=N*TILE/2+14;
 Object.assign(sunL.shadow.camera,{left:-h,right:h,top:h,bottom:-h,far:300+N*14});sunL.position.set(-50*f,90*Math.max(1,f*.8),45*f);sunL.shadow.camera.updateProjectionMatrix();
 controls.maxDistance=240*Math.max(1,f);camera.far=1200*Math.max(1,f);camera.position.set(72*f,78*f,96*f);controls.target.set(0,0,4*f);camera.updateProjectionMatrix()}
function applyTheme(){if(!scene)return;teken();const d=isDark();scene.background=new THREE.Color(d?'#0f1621':'#dbe6ee');mats.plot.color.set(d?'#4c7440':'#9cc67a');mats.asph.color.set(d?'#2c333e':'#626a76');mats.geoBase.color.set(d?'#39413a':'#b7bcae');if(GEO()&&groundG)BuurtGeo.drawGround(scene,groundG,d);if(TL.aan){tlStijl();tlDorp()}}
function pick(e){const r=renderer.domElement.getBoundingClientRect();mouse.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(mouse,camera)}
const tileOf=h=>h.object.userData.tile||{i:clamp(Math.round(h.point.x/TILE+(N-1)/2),0,N-1),j:clamp(Math.round(h.point.z/TILE+(N-1)/2),0,N-1)};
const cellOK=(i,j)=>!GEO()?2:BuurtGeo.cell(i,j);
function hover(e){if(TL.aan&&!moving){tlTip(e);return}if(!tool&&!moving){if(ghost.visible){ghost.visible=false;teken(false)}return}teken(false);pick(e);const h=ray.intersectObjects(plots)[0];
 if(h){const t=tileOf(h),c=occ(t.i,t.j)?0:cellOK(t.i,t.j);ghost.visible=true;ghost.position.set(pos(t.i),2.3,pos(t.j));ghost.material.color.set(c===2?(GEO()?0x2a9d4b:0xf5b700):c===1?0xf5b700:c===3?0xe0602a:0xc62828)}else ghost.visible=false}
function click(e){if(TL.aan&&e.pointerType!=='mouse')tlTip(e);pick(e);
 if(kioskG&&!tool&&!moving){const hk=ray.intersectObjects(kioskG.children,true)[0];if(hk){let g=hk.object;while(g&&!g.userData.trafo)g=g.parent;if(g){selectT(g.userData.trafo);return}}}
 const hb=ray.intersectObjects(world.children,true)[0];
 if(hb&&!tool&&!moving){let g=hb.object;while(g&&!g.userData.id)g=g.parent;if(g){select(g.userData.id);return}}
 const ht=ray.intersectObjects(plots)[0];if(!ht)return;
 const {i,j}=tileOf(ht),o=occ(i,j);
 if((moving||tool)&&!o&&!cellOK(i,j)){setHint('Hier kan niet gebouwd worden: weg, water, bestaande bebouwing of buiten de buurt.');return}
 if(moving&&sel){if(!o){const s=byId(sel);s.i=i;s.j=j;delete s.palen;if(GEO())s.plan=cellOK(i,j);build(s);commit();select(sel)}moving=false;ghost.visible=false;setHint();return}
 if(tool){if(o){select(o.id);return}add(tool,i,j);return}
 select(o?o.id:null)}
function box(g,w,h,d,m,x,y,z){const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);b.position.set(x,y,z);b.castShadow=b.receiveShadow=true;g.add(b);return b}
function gable(g,w,len,hh,m,x,y,z){const s=new THREE.Shape();s.moveTo(-w/2,0);s.lineTo(w/2,0);s.lineTo(0,hh);s.lineTo(-w/2,0);
 const geo=new THREE.ExtrudeGeometry(s,{depth:len,bevelEnabled:false});geo.translate(0,0,-len/2);geo.rotateY(Math.PI/2);const b=new THREE.Mesh(geo,m);b.position.set(x,y,z);b.castShadow=true;g.add(b);return b}
function posts(g,n,x0,z0,dx,max){for(let k=0;k<Math.min(n,max);k++){box(g,.45,1.5,.45,mats.post,x0+k*dx,1.05,z0);box(g,.6,.25,.6,mats.acc,x0+k*dx,1.9,z0)}}
function roofPv(g,n,w,y,z0,rows){for(let k=0;k<n;k++){const c=k%5,r=Math.floor(k/5);const p=box(g,1.4,.1,1,mats.pv,-w/2+1.2+c*(w-2.4)/4,y,z0+r*2.2);p.rotation.x=-.5}}
function build(o){
 if(!world)return;teken();const oud=groups[o.id],vorm=GEO()&&o.pids&&o.pids.length?o.pids.join()+'|'+o.i+','+o.j:null;
 if(oud&&vorm&&oud.userData.vorm===vorm)return; // echte gebouwvorm hangt niet af van label, verwarming, zon of laden
 weg(oud);
 const g=new THREE.Group(),wall=new THREE.MeshStandardMaterial({color:'#f1ede4',roughness:.9,flatShading:true});
 g.userData={id:o.id,wall,base:'#f1ede4'};
 if(GEO()&&o.palen){ // openbare laadpalen op hun eigen plek, wat groter dan echt
  g.userData.base='#1f5eff';wall.color.set('#1f5eff');for(const[a,b]of o.palen){box(g,1.3,4.4,1.3,wall,pos(a),2.3,pos(b));box(g,1.7,.7,1.7,mats.white,pos(a),4.8,pos(b))}world.add(g);groups[o.id]=g;return}
 if(GEO()&&Array.isArray(o.pids)&&!o.pids.length){const d=new THREE.Mesh(new THREE.CylinderGeometry(2.2,2.2,.5,20),wall);d.position.set(pos(o.i),.6,pos(o.j));g.add(d);g.userData.base='#f35279';wall.color.set('#f35279');world.add(g);groups[o.id]=g;return}
 if(GEO()&&o.pids&&o.pids.length){const rm=new THREE.MeshStandardMaterial({color:'#f1ede4',roughness:.9,vertexColors:true});
  if(BuurtGeo.link(o,g,rm)){g.userData.wall=rm;const pm=new THREE.MeshBasicMaterial({color:'#ffffff'}),pl=new THREE.Mesh(new THREE.BoxGeometry(TILE-2.2,.08,TILE-2.2),pm);pl.position.set(pos(o.i),.34,pos(o.j));pl.visible=false;g.add(pl);g.userData.plate=pl;g.userData.vorm=vorm;world.add(g);groups[o.id]=g;return}rm.dispose()}const wp=o.verw==='wp_lucht'||o.verw==='hybride';
 if(o.type==='rij'){const n=clamp(o.aantal,1,14),uw=Math.min(2.6,10/n),W=uw*n,x0=-W/2+uw/2,hh=clamp(2.6+o.m2/80,3.5,6.5);
  box(g,W,hh,6.5,wall,0,hh/2+.3,0);for(let k=1;k<n;k++)box(g,.12,hh,6.6,mats.dark,-W/2+k*uw,hh/2+.3,0);
  gable(g,7,W+.2,2.8,mats.roof,0,hh+.3,0);
  if(o.pv>0){const f=Math.min(1,o.pv/(o.aantal*4)),pw=W*.92*f,p=box(g,pw,.12,2.6,mats.pv,-W*.46+pw/2,hh+1.75,2.2);p.rotation.x=Math.atan(2.8/3.5)}
  posts(g,Math.round(o.lp*n/Math.max(1,o.aantal)),x0,4.6,uw,n);if(wp)for(let k=0;k<Math.min(n,6);k++)box(g,.9,.9,.6,mats.wp,x0+k*uw,.75,-3.8)}
 else if(o.type==='vrij'){const n=clamp(o.aantal,1,4),sz=n===1?6.5:4.2,sp=n===1?[[0,0]]:[[-2.6,-2.6],[2.6,2.6],[2.6,-2.6],[-2.6,2.6]].slice(0,n);
  sp.forEach(([x,z],k)=>{const hh=n===1?4.2:3.2;box(g,sz,hh,sz,wall,x,hh/2+.3,z);gable(g,sz+.6,sz+.4,2.4,mats.roof,x,hh+.3,z);
   if(o.pv>0){const p=box(g,sz*.8,.12,sz*.38,mats.pv,x,hh+1.5,z+sz*.22);p.rotation.x=Math.atan(2.4/(sz/2+.3))}
   if(k<o.lp)posts(g,1,x+sz/2+.6,z+sz/2,0,1);if(wp)box(g,.9,.9,.6,mats.wp,x-sz/2-.7,.75,z)})}
 else if(o.type==='app'){const fl=clamp(Math.ceil(o.aantal/6),2,14),hh=fl*2.8;box(g,9,hh,7,wall,0,hh/2+.3,0);
  for(let f=0;f<fl;f++)box(g,9.08,.9,7.08,mats.glass,0,f*2.8+1.7,0);box(g,9.2,.5,7.2,mats.roofG,0,hh+.55,0);
  if(o.pv>0)roofPv(g,Math.min(10,Math.ceil(o.pv/5)),9,hh+1.1,-2);posts(g,o.lp,-4,4.7,1.15,8);if(o.verw==='wp_bodem'||o.verw==='wp_lucht')box(g,2,1,1.4,mats.wp,3,hh+1.3,2)}
 else if(o.type==='winkel'){const w=clamp(Math.sqrt(o.m2)/3.4,6,10.2),hh=4.6;box(g,w,hh,8,wall,0,hh/2+.3,-.6);box(g,w+.2,.6,1.6,mats.acc,0,3.3,3.9);box(g,w*.5,1,.3,mats.acc,0,hh-.4,3.45);box(g,w*.8,2.2,.1,mats.glass,0,1.5,3.42);
  if(o.pv>0)roofPv(g,Math.min(10,Math.ceil(o.pv/8)),w,hh+.7,-3.5);posts(g,o.lp,-w/2+.8,4.9,1.4,6)}
 else if(o.type==='kantoor'&&(o.func||'kantoor')!=='kantoor'){const w=clamp(Math.sqrt(o.m2)/3,7,10.2),fl=clamp(Math.round(o.m2/1500)+1,1,4),hh=fl*3.4;
  const mm=o.func==='onderwijs'?mats.brick:wall;box(g,w,hh,8.5,mm,0,hh/2+.3,0);for(let f=0;f<fl;f++)box(g,w+.08,1,8.58,mats.glass,0,f*3.4+2,0);box(g,w+.3,.4,8.8,mats.white,0,hh+.5,0);
  if(o.func==='onderwijs'){g.userData.wall=mats.brick===mm?null:wall}
  if(o.pv>0)roofPv(g,Math.min(10,Math.ceil(o.pv/8)),w,hh+1,-3);posts(g,o.lp,-w/2+.8,5.2,1.3,7)}
 else if(o.type==='kantoor'){const fl=clamp(Math.round(o.m2/450),1,14),hh=fl*3.3;box(g,7,hh,7,mats.glass,0,hh/2+.3,0);
  for(let f=1;f<=fl;f++)box(g,7.15,.35,7.15,mats.white,0,f*3.3+.3,0);box(g,7.4,.4,7.4,mats.white,0,.5,0);g.userData.wall=null;
  if(o.pv>0)roofPv(g,Math.min(6,Math.ceil(o.pv/12)),7,hh+1,-1.5);posts(g,o.lp,-4.9,5.1,1.1,9);if((o.verw||'').startsWith('wp')||o.verw==='hybride')box(g,2,1,1.4,mats.wp,0,hh+1.1,2.6)}
 else if(o.type==='fabriek'){const hh=5.5;box(g,10,hh,8,wall,0,hh/2+.3,-.8);
  for(let k=0;k<4;k++){const s=new THREE.Shape();s.moveTo(-1,0);s.lineTo(1,0);s.lineTo(1,2.2);s.lineTo(-1,0);const geo=new THREE.ExtrudeGeometry(s,{depth:8,bevelEnabled:false});geo.translate(0,0,-4);const m=new THREE.Mesh(geo,mats.roofG);m.position.set(-3.75+k*2.5,hh+.3,-.8);m.castShadow=true;g.add(m);box(g,.1,2.1,8,mats.glass,-3.7+k*2.5+1.05,hh+1.35,-.8)}
  const c=new THREE.Mesh(new THREE.CylinderGeometry(.5,.6,7,10),mats.chim);c.position.set(4,hh+3.5,-3.8);c.castShadow=true;g.add(c);
  box(g,3,3.2,.2,mats.dark,-2.5,1.9,3.25);if(o.pv>0)box(g,4.5,.1,3,mats.pv,2.5,hh+.4,1.8);posts(g,o.lp,1.5,4.6,1.2,4)}
 else if(o.type==='batterij'){const n=clamp(Math.ceil(o.kwh/500),1,4);box(g,10,.12,8,mats.dark,0,.36,0);
  for(let k=0;k<n;k++){const z=-2.6+k*(n>1?5.2/(n-1):0);box(g,6,2.6,1.6,mats.white,0,1.7,z);box(g,6.1,.35,1.65,mats.bat,0,2.6,z)}
  for(let k=0;k<4;k++)box(g,.12,1.4,8,mats.dark,k<2?-4.9:4.9,1,0);g.userData.wall=null}
 else{box(g,10,.12,10,mats.dark,0,.36,0);const n=Math.min(o.lp,16),per=Math.ceil(n/2);
  for(let k=0;k<n;k++){const row=k<per?-1:1,c=k<per?k:k-per,x=-4.2+c*(8.4/Math.max(1,per-1));box(g,.12,.02,3.2,mats.white,x+.6,.43,row*2.6);box(g,.45,1.5,.45,mats.post,x,1.1,row*4.2);box(g,.6,.25,.6,mats.acc,x,1.95,row*4.2)}
  g.userData.wall=null}
 const pm=new THREE.MeshBasicMaterial({color:'#ffffff'}),pl=new THREE.Mesh(new THREE.BoxGeometry(TILE-2.2,.08,TILE-2.2),pm);pl.position.y=.34;pl.visible=false;g.add(pl);g.userData.plate=pl;
 g.position.set(pos(o.i),0,pos(o.j));world.add(g);groups[o.id]=g}
let kioskG=null;
function buildKiosks(){if(!scene)return;teken();weg(kioskG);kioskG=new THREE.Group();const cnt={};
 for(const t of trafos()){if(t.id===NIEUW)continue;const k=t.i+','+t.j,n=cnt[k]=(cnt[k]||0)+1,g=new THREE.Group(),m=new THREE.MeshStandardMaterial({color:tCol(t),roughness:.7,flatShading:true});
  box(g,2.6,3,2.1,m,0,1.5,0);box(g,2.9,.3,2.4,mats.dark,0,3.15,0);box(g,.8,1.9,.05,mats.dark,-.5,1.2,1.08);box(g,.14,5,.14,mats.dark,0,5.6,0);
  const dk=new THREE.Mesh(new THREE.CylinderGeometry(1.3,1.3,.35,24),m);dk.position.set(0,8.3,0);g.add(dk);const bolt=new THREE.Mesh(new THREE.ConeGeometry(.55,1.1,4),mats.acc);bolt.position.set(0,9.1,0);bolt.rotation.x=Math.PI;g.add(bolt);
  g.position.set(pos(t.i)+4.1-(n-1)*2.9,0,pos(t.j)+4.1);g.userData.trafo=t.id;g.userData.mat=m;kioskG.add(g)}
 scene.add(kioskG)}
function rebuildAll(){if(!world)return;for(const k in groups)weg(groups[k]);groups={};state.objs.forEach(build);if(GEO()){BuurtGeo.orphans(state,world);BuurtGeo.refreshOcc(state);BuurtGeo.drawOverlay()}else if(window.BuurtGeo)BuurtGeo.wis();buildKiosks();placeRing();tint();if(state.buurt)renderScen()}
const GRIJS='#e6e7ea';
function tint(){if(!world||!window.THREE)return;teken(false);const hot=new THREE.Color('#de5129'),foc=selT&&tById(selT),heatOn=!foc&&cmode==='piek',tr=!foc&&cmode==='trafo';let mx=1;
 const eigen=o=>!!(R&&R.per[o.id]&&R.per[o.id].klant);
 if(heatOn&&R)for(const o of state.objs){const p=R.per[o.id];if(p&&!p.klant)mx=Math.max(mx,p.atPk)}
 for(const o of state.objs){const g=groups[o.id];if(!g)continue;const t=tr&&!eigen(o)&&tById(o.msr),in_=foc&&o.msr===foc.id&&!eigen(o);
  if(g.userData.plate){g.userData.plate.visible=!!(tr||in_);g.userData.plate.material.color.set(in_?tCol(foc):t?tCol(t):'#b0b6bf')}
  if(!g.userData.wall)continue;
  if(foc){g.userData.wall.color.set(in_?tCol(foc):GRIJS);continue} // één trafo gekozen: zijn gebouwen in kleur, de rest grijs
  const c=new THREE.Color(g.userData.base);
  if(heatOn&&R&&R.per[o.id]&&!R.per[o.id].klant)c.lerp(hot,clamp(R.per[o.id].atPk/mx,0,1));if(t)c.lerp(new THREE.Color(tCol(t)),.55);g.userData.wall.color.copy(c)}
 if(kioskG)for(const k of kioskG.children){const t=tById(k.userData.trafo);if(t&&k.userData.mat)k.userData.mat.color.set(foc&&t!==foc?'#b9bdc4':tCol(t))}
 document.querySelectorAll('#trafo-rows tr[data-t]').forEach(x=>x.classList.toggle('gekozen',!!foc&&x.dataset.t===foc.id));if(TL.aan)tlKies()}
function placeRing(){if(!ring)return;teken(false);const o=sel&&byId(sel);ring.visible=!!o;if(o)ring.position.set(pos(o.i),.35,pos(o.j))}

/* ---------- UI ---------- */
// i-bolletje: toont of verbergt de uitleg met het id in data-i
document.addEventListener('click',e=>{const b=e.target.closest('.ib');if(!b)return;e.preventDefault();const u=$('#'+b.dataset.i);if(u)b.setAttribute('aria-expanded',u.classList.toggle('open'))});
const ib=(id,l)=>`<button type="button" class="ib" data-i="${id}" aria-expanded="false" aria-label="Uitleg ${l}">i</button>`;
$('#bar').innerHTML=Object.entries(TYPES).map(([k,t])=>`<button class="tool" data-t="${k}" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>${t.l}</button>`).join('');
$('#thst').innerHTML=SLIM.map(([v,t])=>`<option value="${v}">${t}</option>`).join('');
$('#strat').innerHTML=STRATS.map(([v,t])=>`<option value="${v}">${t}</option>`).join('');
function setTool(t){tool=t&&tool!==t?t:null;moving=false;if(GEO()&&$('#bmap').getAttribute('aria-pressed')!=='true')BuurtGeo.setOverlay(!!tool,state);document.querySelectorAll('.tool').forEach(b=>b.setAttribute('aria-pressed',b.dataset.t===tool));if(!tool&&ghost)ghost.visible=false;setHint()}
function setHint(m){$('#hint').textContent=m?m:moving?'Klik op een leeg kavel om het gebouw te verplaatsen. Esc annuleert.':tool?`${TYPES[tool].l}: klik op een leeg kavel om te plaatsen. Esc stopt.`:'Sleep om te draaien, scroll om te zoomen. Klik op een gebouw om het aan te passen.'+(GEO()?(BuurtGeo.info().plan?' Bouwruimte: groen = binnen een bouwvlak, geel = buiten een bouwvlak (bouwregels checken), oranje = bestemming vraagt een planwijziging.':' Bouwruimte: geel = vrije grond (geen bestemmingsplan gevonden).'):'')}
const nextId=()=>Math.max(0,...state.objs.map(o=>o.id))+1;
function add(type,i,j){const id=nextId(),cnt=state.objs.filter(o=>o.type===type).length+1;
 const o=Object.assign({id,type,i,j,name:TYPES[type].l+' '+cnt},TYPES[type].d);if(GEO())o.plan=cellOK(i,j);const nt=nearestT(i,j);if(nt)o.msr=nt.id;state.objs.push(o);build(o);tint();commit();select(id);recompute()}
function nearestT(i,j){let b=null,bd=1e9;for(const t of trafos()){if(t.id===NIEUW)continue;const d=(t.i-i)**2+(t.j-j)**2;if(d<bd){bd=d;b=t}}return b}
const toEditor=()=>{const sd=$('.side');if(innerWidth<=900)sd.scrollIntoView({block:'start'});else sd.scrollTo({top:Math.max(0,$('#editor').offsetTop-sd.offsetTop-12),behavior:'smooth'})};
const naarEditor=()=>{if(!(TL.aan&&innerWidth<=900))toEditor()}; // met de tijdlijn aan blijft op een telefoon de kaart in beeld
function selectT(id){sel=null;selT=id;drawWeek();placeRing();tint();renderEditor();naarEditor()}
function select(id){const had=selT;sel=id;selT=null;if(had){tint();drawWeek()}placeRing();renderEditor();if(id)naarEditor()}
const FIELDS={
 name:{l:'Naam',t:'text'},aantal:{l:'Aantal woningen',t:'num',min:1,max:2000},ekwh:{l:'Basisverbruik per woning (kWh/jaar, zonder laden en warmte)',t:'num',min:100,max:20000},m2:{l:o=>TYPES[o.type].cat==='w'?'m² per woning':'Vloeroppervlak (m²)',t:'num',min:20,max:200000},
 func:{l:'Functie (profiel)',t:'sel',o:o=>FUNCS[o.type]},label:{l:'Energielabel / isolatie',t:'sel',o:LABELS},verw:{l:'Verwarming',t:'sel',o:VERW},pv:{l:'Zonnepanelen (kWp totaal)',t:'num',min:0,max:20000},
 lp:{l:'Laadpunten',t:'num',min:0,max:2000},lpkw:{l:'Vermogen per laadpunt',t:'sel',o:KW,n:1},evkwh:{l:'Laadvraag per punt (kWh/jaar)',t:'num',min:0,max:50000},
 lpo:{l:'Laadplek',t:'sel',o:[['thuis','Eigen laadpunt bij de woning'],['straat','Openbare laadpaal bij de woning']]},
 gebruik:{l:'Gebruikers',t:'sel',o:[['straat','Openbare laadpaal (bewoners en bezoek)'],['publiek','Bezoekers (kort, tussen 8 en 22 uur)'],['werk','Werknemers (overdag)']]},
 kwh:{l:'Capaciteit (kWh)',t:'num',min:10,max:20000},kw:{l:'Vermogen (kW)',t:'num',min:1,max:10000},
 bstrat:{l:'Strategie',t:'sel',o:[['piek','Peak shaving op doelvermogen'],['zon','Eigen verbruik zon'],['prijs','Prijs (day-ahead 2024)']]},
 doel:{l:'Doelvermogen buurt (kW, 0 = 90% van de capaciteit)',t:'num',min:0,max:50000}};
const LAYOUT={w:['name','aantal|m2','ekwh','label','verw','pv','lp|lpkw','lpo','evkwh'],u:['name','func','m2','label','verw','pv','lp|lpkw','evkwh'],l:['name','gebruik','lp|lpkw','evkwh'],b:['name','kwh|kw','bstrat','doel']};
function fieldHtml(o,k){const f=FIELDS[k],l=typeof f.l==='function'?f.l(o):f.l,id='f-'+k,opts=typeof f.o==='function'?f.o(o):f.o;
 if(f.t==='sel')return`<label class="fld"><span>${l}</span><select id="${id}" data-k="${k}">${opts.map(([v,t])=>`<option value="${v}"${String(o[k])===String(v)?' selected':''}>${t}</option>`).join('')}</select></label>`;
 return`<label class="fld"><span>${l}</span><input id="${id}" data-k="${k}" ${f.t==='num'?`type="number" inputmode="decimal" min="${f.min}" max="${f.max}"`:'type="text" maxlength="60"'} value="${esc(o[k]??(k==='ekwh'?Math.round(kwhWoning(o.type,o.m2,o.bj)*(+o.kf||1)):''))}"></label>`}
function renderEditor(onlyStats){
 const ed=$('#editor'),o=sel&&byId(sel),tt=!o&&selT&&tById(selT);
 if(tt){const r=R&&R.TR.find(x=>x.t===tt),c=+tt.cap||0;
  ed.innerHTML=`<p class="lab">Trafo / MSR${tt.src?' · '+esc(tt.src):''}</p><h2><span style="display:inline-block;width:14px;height:14px;border-radius:3px;background:${tCol(tt)};margin-right:8px"></span>${esc(tt.name)} ${ib('ed-uit','over deze trafo')}</h2>
   <label class="fld"><span>Naam</span><input id="tf-name" type="text" maxlength="60" value="${esc(tt.name)}"></label>
   <label class="fld"><span>Capaciteit (kW)</span><input id="tf-cap" type="number" min="0" max="5000" value="${c}"></label>
   <dl class="mini"><dt>Aangesloten objecten</dt><dd>${r?r.no:0}</dd><dt>Woningen</dt><dd>${r?nf.format(r.nw):0}</dd><dt>Verwachte piek</dt><dd>${r?nf.format(r.vpk)+' kW':'–'}</dd>${r&&r.pk?`<dt>Moment</dt><dd>${when(r.pki)}</dd>`:''}<dt>Planningspiek</dt><dd>${r?nf.format(r.plan)+' kW':'–'}</dd>${r&&r.rw&&rwAan?`<dt>Rekenwaarde</dt><dd>${nf.format(r.rw.pk)} kW</dd>`:''}${tt.pk?`<dt>Piek volgens Liander</dt><dd>${nf.format(tt.pk)} kW</dd>`:''}${r&&r.ex?`<dt>Piek teruglevering</dt><dd>${nf.format(r.ex)} kW</dd>`:''}${c?`<dt>Belasting (planning)</dt><dd>${r?nf.format(r.mx/c*100)+'%'+(r.ex>r.plan?' (teruglevering)':''):'0%'}</dd>`:''}${tt.nbl?`<dt>NBL-limiet</dt><dd>${nf.format(tt.nbl)} kW</dd>`:''}</dl>
   <p class="note uitleg" id="ed-uit" style="margin-top:14px">De netbelasting van deze trafo staat in de grafiek onder de kaart. Klik op een gebouw en kies bij "Trafo" een andere trafo om de toewijzing te wijzigen.</p><div class="acts"><button class="btn" id="tf-los">Selectie opheffen</button><button class="btn warn" id="tf-del">Trafo verwijderen</button></div>`;
  $('#tf-name').onchange=e=>{tt.name=e.target.value.slice(0,60);commit();renderTrafos();drawWeek()};
  $('#tf-cap').onchange=e=>{const v=parseFloat(e.target.value);if(v>=0){tt.cap=v;commit();recompute()}};
  $('#tf-los').onclick=()=>select(null);
  $('#tf-del').onclick=()=>{state.trafos=trafos().filter(t=>t!==tt);for(const x of state.objs)if(x.msr===tt.id)x.msr=(nearestT(x.i,x.j)||{}).id;selT=null;buildKiosks();tint();commit();renderEditor();recompute()};return}
 if(!o){ed.innerHTML=`<div class="kop-i"><h2>Ontwerpen</h2>${ib('ed-uit','ontwerpen')}</div><p>Klik op een gebouw om het aan te passen.</p><p class="note uitleg" id="ed-uit">Kies een type in de bouwbalk en klik op een leeg kavel om iets toe te voegen. Per gebouw stel je omvang, functie, isolatie, verwarming, zonnepanelen en laadpunten in. Of importeer een bestaande buurt uit de BAG en ontwerp daarop verder: vervang de cv-ketels, voeg laadpleinen toe of zet er een batterij bij.</p>`;return}
 const p=R&&objStat(o),stats=p?`<dl class="mini" id="ostats"><dt>Jaarafname</dt><dd>${nf1.format(p.yr/1000)} MWh</dd><dt>Eigen piek</dt><dd>${nf.format(p.pk)} kW</dd><dt>Op buurtpiek</dt><dd>${nf.format(p.atPk)} kW</dd><dt>${o.type==='batterij'?'Ontladen':'Teruglevering'}</dt><dd>${nf1.format(p.ex/1000)} MWh</dd></dl>`:'';
 const netTekst=()=>`Automatisch (nu: ${klant(o)?'eigen klanttrafo':'buurttrafo'})`;
 if(onlyStats&&$('#ostats')){$('#ostats').outerHTML=stats;if($('#f-net'))$('#f-net').options[0].textContent=netTekst();return}
 const lay=LAYOUT[TYPES[o.type].cat],mee=o.pids&&o.pids.length?state.objs.filter(x=>x!==o&&(x.pids||[]).some(p=>o.pids.includes(p))).slice(0,8):[];
 ed.innerHTML=`<p class="lab">${TYPES[o.type].l}${o.src?o.type==='laadplein'?' · uit Liander-data':' · uit BAG':''}</p><div class="kop-i"><h2>${esc(o.name)}</h2>${o.src||GEO()?ib('ed-uit','over dit object'):''}</div><div class="note uitleg" id="ed-uit">${o.src?`<p>${esc(o.src)}</p>`:''}${GEO()?`<p>${o.pids&&!o.pids.length?'Deze functie zit in een gebouw met woningen en heeft geen eigen gebouwvorm (gele schijf).':o.pids&&o.pids.length?`Echte gebouwvorm uit 3DBAG (${o.pids.length} pand${o.pids.length>1?'en':''}). Verwijderen = slopen: de grond komt vrij voor nieuwbouw.`:''}</p><p id="geo-best"></p>`:''}</div>`+lay.map(r=>r.includes('|')?`<div class="two">${r.split('|').map(k=>fieldHtml(o,k)).join('')}</div>`:fieldHtml(o,r)).join('')+stats+
  (trafos().length||1?`<div class="row" style="align-items:end"><label class="fld" style="flex:1"><span>Trafo</span><select id="f-msr"><option value="">Geen trafo</option>${trafos().map(t=>`<option value="${esc(t.id)}"${t.id===o.msr?' selected':''}>${esc(t.name)}</option>`).join('')}</select></label><button class="btn" id="newT" style="margin-bottom:12px">Nieuwe trafo hier</button></div>`:'')+
  (TYPES[o.type].cat==='u'?`<label class="fld"><span>Netaansluiting</span><select id="f-net"><option value="">${netTekst()}</option><option value="buurt"${o.net==='buurt'?' selected':''}>Buurttrafo</option><option value="eigen"${o.net==='eigen'?' selected':''}>Eigen klanttrafo</option></select></label>`:'')+
  (mee.length?`<p class="note">In hetzelfde pand:</p><div class="acts">${mee.map(x=>`<button class="btn" data-mee="${x.id}">${esc(x.name)}</button>`).join('')}</div>`:'')+(GEO()?`<p class="note" id="geo-note">${o.pids||!BuurtGeo.info().plan?'':o.plan===3?'Let op: de bestemming (bijvoorbeeld verkeer of groen) staat hier geen gebouw toe. Hier bouwen vraagt een planwijziging.':o.plan===1?'Buiten een bouwvlak. Of hier gebouwd mag worden, hangt af van de bouwregels in het plan.':o.plan===2?'Binnen een bouwvlak van het bestemmingsplan.':''}</p>`:'')+`<div class="acts" style="margin-top:6px">${GEO()&&o.pids&&o.pids.length?'':'<button class="btn" id="mv">Verplaatsen</button>'}<button class="btn" id="dup">Dupliceren</button><button class="btn warn" id="del">${GEO()&&o.pids&&o.pids.length?'Slopen':'Verwijderen'}</button></div>`;
 ed.querySelectorAll('[data-k]').forEach(el=>{
  const up=()=>{const k=el.dataset.k,f=FIELDS[k];let v=el.value;if(f.t==='num'||f.n){v=parseFloat(v);if(!isFinite(v))return;if(f.min!=null)v=clamp(v,f.min,f.max)}
   const kl=k==='m2'&&o.pf===0&&basisPiek(o)<KV_MAX;if(k==='verw'&&o.src&&o.verw0===undefined)o.verw0=o.verw;o[k]=v;if(kl&&basisPiek(o)>=KV_MAX)delete o.pf; // te groot geworden voor een kleine aansluiting
   if(k==='name'){ed.querySelector('h2').textContent=v;renderWho();return}if(k==='func'){delete o.km2;delete o.pf;if(/kWh per jaar/.test(o.src||''))o.src=o.src.split('; ').filter(x=>!/kWh per jaar/.test(x)).join('; ')}if(k==='m2'&&!o.ekwh){const e=ed.querySelector('[data-k=ekwh]');if(e)e.value=Math.round(kwhWoning(o.type,o.m2,o.bj)*(+o.kf||1))}build(o);tint();schedule()};
  el.addEventListener('input',up);el.addEventListener('change',()=>{up();commit()})});
 if(GEO()){const oi=o.id;BuurtGeo.bestemming(o.i,o.j).then(b=>{if(b&&sel===oi&&$('#geo-best'))$('#geo-best').textContent='Bestemming (bestemmingsplan): '+b}).catch(()=>{})}
 ed.querySelectorAll('[data-mee]').forEach(b=>b.onclick=()=>select(+b.dataset.mee));
 if($('#mv'))$('#mv').onclick=()=>{moving=true;tool=null;document.querySelectorAll('.tool').forEach(b=>b.setAttribute('aria-pressed','false'));setHint()};
 $('#dup').onclick=()=>{const t=freeNear(o.i,o.j);if(!t)return;const id=nextId(),c=Object.assign({},o,{id,i:t[0],j:t[1],name:o.name+' (kopie)'});delete c.src;delete c.pids;delete c.palen;delete c.bb;if(GEO())c.plan=cellOK(t[0],t[1]);state.objs.push(c);build(c);commit();select(id);recompute()};
 $('#del').onclick=del;
 if($('#f-net'))$('#f-net').onchange=e=>{o.net=e.target.value||undefined;commit();recompute();renderEditor()};
 $('#f-msr').onchange=e=>{o.msr=e.target.value||undefined;commit();tint();recompute()};
 $('#newT').onclick=()=>{state.trafos=trafos();const id='n'+Date.now().toString(36),t={id,name:'Nieuwe trafo '+(state.trafos.length+1),cap:400,nbl:0,pk:0,i:o.i,j:o.j,src:'eigen ontwerp'};state.trafos.push(t);o.msr=id;buildKiosks();commit();renderEditor();recompute()}}
function freeNear(i0,j0){for(let r=0;r<N;r++)for(let di=-r;di<=r;di++)for(let dj=-r;dj<=r;dj++){if(Math.max(Math.abs(di),Math.abs(dj))!==r)continue;const i=i0+di,j=j0+dj;if(i>=0&&j>=0&&i<N&&j<N&&!occ(i,j)&&cellOK(i,j))return[i,j]}return null}
function del(){if(!sel)return;const dd=byId(sel);if(GEO()&&dd&&dd.pids&&dd.pids.length){state.geo.sloop=(state.geo.sloop||[]).concat(dd.pids);BuurtGeo.refreshOcc(state);BuurtGeo.drawOverlay()}state.objs=state.objs.filter(o=>o.id!==sel);if(groups[sel]){weg(groups[sel]);delete groups[sel];teken()}sel=null;placeRing();commit();renderEditor();recompute()}
$('#bar').addEventListener('click',e=>{const b=e.target.closest('.tool');if(b)setTool(b.dataset.t)});
$('#contrib').addEventListener('click',e=>{const r=e.target.closest('.cb');if(r){select(+r.dataset.id);window.scrollTo({top:0,behavior:'smooth'})}});
$('#contrib').addEventListener('keydown',e=>{if(e.key==='Enter'){const r=e.target.closest('.cb');if(r)select(+r.dataset.id)}});
function setCmode(m){cmode=cmode===m&&!selT?'normaal':m;if(selT){selT=null;renderEditor();drawWeek()}$('#heatmap').setAttribute('aria-pressed',cmode==='piek');$('#tmap').setAttribute('aria-pressed',cmode==='trafo');tint()}
$('#heatmap').onclick=()=>setCmode('piek');
/* ---------- buurtscenario: EV-aandeel, verwarming en zon-PV voor de hele buurt ---------- */
const KWP_M2=.2,LORD=['A+','A','B','C','D','EFG'];
function zonMax(){const sc=state.scen||{};return sc.zk==null?1:sc.zk} // max. aantal RVO-belemmeringen voor 'kansrijk'
/* Welk deel van het dak van pand p hoort bij object o? Delen objecten een pand, dan telt het dak maar één keer, gelijk verdeeld. Zijn de panelen op dat
   dak geteld op de luchtfoto (o.zf), dan hoort het hele dak bij het object waar die panelen bij staan. */
let PDEEL=null,PDk=null;function pandDeel(){const k=state.objs;if(PDk!==k||PDEEL.n!==k.length){const m=new Map(),f=new Map();for(const o of k)for(const p of new Set(o.pids||[])){m.set(p,(m.get(p)||0)+1);if(o.zf)f.set(p,o)}PDEEL={m,f,n:k.length};PDk=k}return PDEEL}
function dakDeel(p,o){const D=pandDeel(),f=D.f.get(p);return f?+(f===o):1/(D.m.get(p)||1)}
function pvPot(o){
 if(o.pids&&!o.pids.length)return{kwp:0,bron:'gedeeld'}; // plint in een woongebouw: het dak telt al mee bij de woningen
  // kWp potentieel: 3DBAG-dakoppervlak als dat er is, anders een kental; met RVO-data alleen kansrijke daken
 if(GEO()&&o.pids&&o.pids.length){let m=0,ok=false;const zm=zonMax(),Z=ZON&&ZON.p;for(const p of o.pids){const v=BuurtGeo.pvm2(p);if(v==null)continue;ok=true;const b=Z&&Z[p];if(Z&&zm<9&&b&&b[0]>zm)continue;m+=v*dakDeel(p,o)}if(ok)return{kwp:Math.round(m*KWP_M2*10)/10,bron:'3dbag'}}
 const c=TYPES[o.type].cat;let f=1;if(ZON&&ZON.p&&zonMax()<9&&o.pids&&o.pids.length){let n=0,k=0;for(const p of o.pids){const b=ZON.p[p];if(!b)continue;n++;if(b[0]<=zonMax())k++}if(n)f=k/n}
 if(c==='w')return{kwp:Math.round(o.aantal*(o.type==='app'?1.5:o.type==='vrij'?6:4)*f*10)/10,bron:'kental'};if(c==='u')return{kwp:Math.round((o.m2||0)/(o.func==='industrie'?1:3)*.6*KWP_M2*f),bron:'kental'};return{kwp:0,bron:''}}
// huidig EV-aandeel (%) dat al aan de openbare laadpalen laadt; 0 als die niet bekend zijn
const evNu=()=>{const e=state.buurt&&state.buurt.ev;return e&&e.palen!=null?Math.round(e.share*100):0};
/* Verwarming van de woningen: een schuifje per optie, samen altijd 100%. state.scen.w = gekozen procenten; zonder w geldt de huidige verdeling.
   Uitgangspunt is steeds de verwarming van vóór het scenario (o.verw0). De uitkomst hangt dus niet af van de volgorde waarin je schuift. */
const MIX=VERW.map(v=>v[0]),woningen=()=>state.objs.filter(o=>TYPES[o.type].cat==='w');
const mixVan=f=>{const g=Object.fromEntries(MIX.map(k=>[k,0]));for(const o of woningen())g[f(o)]+=o.aantal;return g};
// hele procenten naar verhouding van g die samen precies tot zijn; de grootste resten gaan omhoog
function heel(g,tot){const s=MIX.reduce((t,k)=>t+(g[k]||0),0),n={},r=[];if(!s)return null;let over=tot;
 for(const k of MIX){const v=(g[k]||0)/s*tot;n[k]=Math.floor(v);over-=n[k];r.push([k,v-n[k]])}r.sort((a,b)=>b[1]-a[1]);for(let i=0;i<over;i++)n[r[i][0]]++;return n}
// optie k naar v%: de cv-ketel vangt het verschil op; is die op 0%, dan de andere opties naar verhouding
function schuif(b,k,v){if(k!=='gas'&&b.gas+b[k]>=v)return{...b,[k]:v,gas:b.gas+b[k]-v};
 return{...(heel({...b,gas:0,[k]:0},100-v)||{...heel(b,0),wp_lucht:100-v}),[k]:v}}
/* Verdeelt de woningen over de opties. Alleen wat nodig is gaat over, elk blok in zijn geheel. Warmtenet: eerst de grootste flats. Warmtepompen en
   elektrisch: eerst de best geïsoleerde en nieuwste woningen. Terug naar de cv-ketel: eerst de slechtst geïsoleerde. */
const beste=(a,b)=>LORD.indexOf(a.label)-LORD.indexOf(b.label)||(b.bj||0)-(a.bj||0)||b.id-a.id;
const EERST={warmtenet:(a,b)=>(b.type==='app')-(a.type==='app')||b.aantal-a.aantal||b.id-a.id,wp_bodem:beste,wp_lucht:beste,elektrisch:beste,hybride:beste,gas:(a,b)=>beste(b,a)};
function verdeelWarmte(W,w){const nu=mixVan(o=>o.verw0),h=heel(nu,100),tot=W.reduce((t,o)=>t+o.aantal,0);for(const o of W)o.verw=o.verw0;if(!w||!h||MIX.every(k=>w[k]===h[k]))return;
 const te={};for(const k of MIX)te[k]=nu[k]-tot*w[k]/100; // zoveel woningen te veel (+) of te weinig (-)
 for(const k in EERST)if(te[k]<0)for(const o of W.slice().sort(EERST[k])){const m=o.aantal/2,v=o.verw;if(v===k||te[v]<m||-te[k]<m)continue;o.verw=k;te[v]-=o.aantal;te[k]+=o.aantal}}
/* Zonnepanelen: de schuif loopt van niets (0%) via de panelen van nu naar volle kansrijke daken (100%). Wat er nu ligt (o.pv0) blijft liggen, ook op
   een dak met meer belemmeringen. Erboven krijgt elk gebouw hetzelfde deel van zijn vrije kansrijke dak erbij, eronder gaat overal evenveel af. */
const metDak=()=>state.objs.filter(o=>{const c=TYPES[o.type].cat;return c==='w'||c==='u'});
/* Isolatie: gebouwen met een slechter label dan sc.iso gaan naar dat label, sc.isp procent ervan (woningen geteld, andere gebouwen in m²). De slechtst
   geïsoleerde en oudste gaan eerst, elk blok in zijn geheel. o.lab0 is het label van vóór het scenario en staat alleen op gebouwen die meedoen. */
const lr=l=>LORD.indexOf(l),isoDeel=sc=>sc.isp??100;
function isoleer(sc){const D=metDak();for(const o of D)if(o.lab0){o.label=o.lab0;delete o.lab0}if(!sc.iso)return;
 for(const c of['w','u']){const g=o=>c==='w'?o.aantal:o.m2,K=D.filter(o=>TYPES[o.type].cat===c&&lr(o.label)>lr(sc.iso)).sort((a,b)=>lr(b.label)-lr(a.label)||(a.bj||0)-(b.bj||0)||a.id-b.id);
  let rest=K.reduce((t,o)=>t+g(o),0)*isoDeel(sc)/100;for(const o of K)if(rest>=g(o)/2){o.lab0=o.label;o.label=sc.iso;rest-=g(o)}}}
// scenario uit een geladen ontwerp: alleen bekende keuzes en getallen
function leesScen(x){if(!x||typeof x!=='object')return undefined;const g=(v,d)=>isFinite(+v)?clamp(+v,0,100):d,r={ev:g(x.ev,0),pv:g(x.pv,0)};
 if([0,1,9].includes(x.zk))r.zk=x.zk;if(x.ol&&['laag','midden','hoog'].includes(x.ol.s)&&[2030,2035,2040,2045,2050].includes(x.ol.j))r.ol={s:x.ol.s,j:x.ol.j};
 if(x.w&&MIX.every(k=>x.w[k]>=0)&&MIX.reduce((t,k)=>t+x.w[k],0)===100)r.w=Object.fromEntries(MIX.map(k=>[k,+x.w[k]]));if(LORD.includes(x.iso)){r.iso=x.iso;r.isp=g(x.isp,100)}if(x.kook!=null&&isFinite(+x.kook))r.kook=clamp(g(x.kook),KOOK_GAS,100);if(x.airco!=null&&isFinite(+x.airco))r.airco=g(x.airco);if(x.acv===0)r.acv=0;return r}
function pvStand(){let nu=0,vrij=0;for(const o of metDak()){const n=o.pv0??(+o.pv||0);nu+=n;vrij+=Math.max(0,pvPot(o).kwp-n)}const vol=nu+vrij,pct=vol?nu/vol*100:0;return{nu,vol,pct,stap:Math.round(pct)}}
function scenDefaults(){const b=state.buurt,e=b&&b.ev,ev=e?Math.round((e.mode==='pct'?e.pct/100:e.share)*100):8;return{ev,pv:pvStand().stap}}
function applyScen(k){const sc=state.scen,apa=state.buurt&&state.buurt.ev?state.buurt.ev.apa:.95;
 const W=state.objs.filter(o=>TYPES[o.type].cat==='w');
 // boven het huidige aandeel krijgen extra auto's een laadplek naar woning en gebouw (verdeelLaden); eronder laden de openbare laadpalen minder
 if(k==='ev'&&sc.ol&&OLB){verdeelOutlook(state.objs,sc.ol,Math.max(0,sc.ev-evNu())/100,apa);for(const o of state.objs)if(o.gebruik==='straat'&&o.src)o.evkwh=PAAL_KWH}
 else if(k==='ev'){const nu=evNu();verdeelLaden(state.objs,Math.max(0,sc.ev-nu)/100,apa);
  if(nu)for(const o of state.objs)if(o.gebruik==='straat'&&o.src)o.evkwh=Math.round(PAAL_KWH*Math.min(1,sc.ev/nu))}
 for(const o of W)if(o.verw0===undefined)o.verw0=o.verw;
 if(k==='iso'||k==='isp')isoleer(sc);
 if(k==='w'||(k==='iso'||k==='isp')&&sc.w)verdeelWarmte(W,sc.w); // na het isoleren opnieuw: warmtepompen komen eerst in de best geïsoleerde woningen
 if(k==='pv'){const D=metDak();for(const o of D)if(o.pv0===undefined)o.pv0=+o.pv||0;const{pct,stap}=pvStand(),v=sc.pv; // op de stand van nu: precies de panelen van nu
  for(const o of D){const n=o.pv0;o.pv=Math.round((v===stap?n:v<pct?n*v/pct:n+Math.max(0,pvPot(o).kwp-n)*(v-pct)/(100-pct))*10)/10}}}
function plekTekst(){const W=state.objs.filter(o=>o.src&&TYPES[o.type].cat==='w'),n=W.reduce((t,o)=>t+o.aantal,0),m=W.reduce((t,o)=>t+(eigenPlek(o)?o.aantal:0),0),b=W.some(o=>o.ep!=null);
 return n?`${b?`Bij ${m&&m<n*.01?'minder dan 1':nf.format(m/n*100)}% van de woningen past een auto op eigen grond aan de straat (Kadaster en BGT)`:`Vrijstaande en twee-onder-een-kapwoningen (${nf.format(m/n*100)}% van de woningen) hebben in het model een eigen plek`}. Die laden thuis, de andere vooral aan een openbare laadpaal.`:''}
function laadTekst(){const n={thuis:0,straat:0,werk:0};for(const o of state.objs){if(!(o.lp>0)||!o.src||o.type==='laadplein')continue;const p=pattern(o);if(n[p]!=null)n[p]+=o.lp}
 const v=k=>nf.format(n[k]),som=n.thuis+n.straat+n.werk;return`${plekTekst()} Een deel van de extra auto's laadt op het werk, bij kantoren, scholen en bedrijven.${som?` Nu extra laadpunten: ${v('straat')} openbaar, ${v('thuis')} eigen en ${v('werk')} op het werk.`:''} Snelladers tellen niet mee. Bron: Nationaal Laadonderzoek 2025.`}
function renderScen(){const show=!!state.buurt;for(const e of document.querySelectorAll('[data-buurt]'))e.hidden=!show;$('#scen-kop').textContent=show?'Buurtscenario':'Sturing';if(!show)return;loadOl();if(ZONcode!==zonCode(state.buurt))loadZon(zonCode(state.buurt));
 const sc=state.scen||scenDefaults(),apa=state.buurt.ev?state.buurt.ev.apa:.95;
 const W=state.objs.filter(o=>TYPES[o.type].cat==='w'),nw=W.reduce((t,o)=>t+o.aantal,0);
 $('#sc-ev').value=sc.ev;$('#sc-ev-o').textContent=`${sc.ev}% (≈ ${nf.format(Math.round(nw*apa*sc.ev/100))} e-auto's bij ${apa.toLocaleString('nl-NL',{maximumFractionDigits:2})} auto per adres)`;
 renderOl(sc);
 const np=state.buurt.ev&&state.buurt.ev.palen;$('#sc-ev-note').textContent=np==null?'':`Nu ongeveer ${evNu()}%. ${np?`In deze buurt ${np>1?'staan '+nf.format(np)+' openbare laadpalen':'staat 1 openbare laadpaal'}`:'In deze buurt staan geen openbare laadpalen'}; wie thuis laadt, zit al in het stroomverbruik van de woningen. ${sc.ol&&OLB?olTekst(sc.ol):laadTekst()}`;
 renderIso(sc);renderMix();renderKook();renderAirco();
 let cur=0,n3=0,nt=0;for(const o of metDak()){const p=pvPot(o);cur+=+o.pv||0;if(p.bron!=='gedeeld')nt++;if(p.bron==='3dbag')n3++}const zs=pvStand();
 let zk=0,zt=0;if(ZON&&ZON.p)for(const o of state.objs)for(const p of o.pids||[]){const b=ZON.p[p];if(!b)continue;zt++;if(b[0]<=zonMax())zk++}
 $('#sc-zk').value=String(zonMax());$('#sc-zk-wrap').hidden=!(ZON&&ZON.p);
 $('#sc-zk-note').textContent=ZON&&ZON.p?`${nf.format(zk)} van ${nf.format(zt)} panden kansrijk volgens RVO (Kansrijke daken voor zonnestroom, 2024). Belemmeringen: monument, eigendom (VvE/huur), parkeren, constructie, asbest, netcongestie, aansluiting kleinverbruik, kassen.`:'';
 $('#sc-pv').value=sc.pv;$('#sc-pv-o').textContent=`${sc.pv}% van het ${ZON&&ZON.p&&zonMax()<9?'kansrijke':'geschikte'} dak${sc.pv===zs.stap?' (nu)':`, nu ${zs.stap}%`}`;
 const kW=v=>nf.format(Math.round(v));$('#sc-pv-note').textContent=`Er ligt nu ${kW(zs.nu)} kWp. Met alle ${ZON&&ZON.p&&zonMax()<9?'kansrijke':'geschikte'} daken vol wordt het ${kW(zs.vol)} kWp. ${Math.abs(cur-zs.nu)<1?'':`In dit scenario is het ${kW(cur)} kWp. `}`+
  (state.buurt.zon==='liander'?'De panelen van nu volgen uit de teruglevering per postcode (Liander, 1 januari 2026), ook bij kleine bedrijven. Welk dak ze heeft, is geschat. '+(state.buurt.foto?`Grote daken zonder woning, vanaf 80 kWp, zijn geteld op de luchtfoto's van 2025 en 2026. Kleinere velden achter een grote aansluiting (meer dan 3x80 A) ontbreken. `:'Panelen achter grote aansluitingen (meer dan 3x80 A) ontbreken. '):'De panelen van nu volgen uit het percentage woningen met zonnepanelen (CBS). ')+
  'Schuif je omhoog, dan komen er panelen bij op vrije daken; wat er ligt, blijft liggen. '+(n3?`Dakoppervlak uit 3DBAG voor ${n3} van ${nt} gebouwen (60% van platte en 50% van schuine daken, 0,2 kWp/m²)`+(n3<nt?'; de rest geschat.':'.'):'Geschat met kentallen per woning en m²; met "Echte kaart" gebruikt Energie Buurtlab het dakoppervlak uit 3DBAG.')}
function renderKook(){const W=woningen(),n=W.reduce((t,o)=>t+o.aantal,0),g=W.reduce((t,o)=>t+(metGas(o.verw)&&metGas(o.verw0||o.verw)?o.aantal:0),0),v=kookDeel(),el=$('#sc-kook');el.value=v;el.disabled=!g;
 const nu=W.reduce((t,o)=>t+o.aantal*(metGas(o.verw0||o.verw)?KOOK_GAS:100),0)/(n||1),dan=n?((n-g)*100+g*v)/n:0;
 $('#sc-kook-o').textContent=g?`${v}%${v===KOOK_GAS?' (nu, geschat)':`, nu ongeveer ${KOOK_GAS}%`}`:'geen woningen op gas';
 $('#sc-kook-uit').textContent=`Samen kookt ${nf.format(dan)}% van alle woningen elektrisch${Math.round(dan)===Math.round(nu)?'':`, nu ongeveer ${nf.format(nu)}%`}.`;
 $('#sc-kook-note').textContent=`Woningen zonder gasverwarming koken standaard elektrisch, ook als ze in dit scenario van het gas af gaan. De schuif gaat over woningen met een cv-ketel of hybride warmtepomp. Daarvan kookt nu naar schatting ${KOOK_GAS}% elektrisch; per buurt is dat niet bekend. Alleen overstappers tellen extra, want wie al elektrisch kookt, zit in het stroomverbruik van nu. Een overstapper gebruikt ${KOOK_KWH} kWh per jaar, met rond 18 uur gemiddeld 0,3 kW per woning. Sommige netbeheerders rekenen met 0,8 kW.`}
function renderAirco(){const W=woningen(),n=W.reduce((t,o)=>t+(o.src?o.aantal:0),0),nu=acNu(),v=acDeel(),el=$('#sc-airco'),x=n*acX(),kw=a=>nf.format(a)+' kW';el.min=nu;el.value=v;el.disabled=!n;
 $('#sc-airco-o').textContent=`${v}%${v===nu?' (nu, geschat)':`, nu ongeveer ${nu}%`}`;$('#sc-acv-w').hidden=!(x>0);$('#sc-acv').checked=acWarm();
 const uit=$('#sc-airco-uit');uit.hidden=!(x>0&&P);uit.textContent='';if(x>0&&P){let w=0,k=0;for(const o of W)for(const[,u,c]of termen(o))if(u==='v')w+=c;else if(u==='c')k+=c*(1-acKoel(0)/acKoel(acX()));const top=u=>{const a=unit(u),m=maxOf(a);return[m,when(a.indexOf(m))]},[c,ck]=top('c'),[h,hk]=top('v');
  uit.textContent=`${nf.format(x)} woningen krijgen er een vaste airco bij. Koelen vraagt daardoor hooguit ${kw(k*c)} extra (${ck})${w>0?` en verwarmen ${kw(w*h)} (${hk})`:''}.`}
 $('#sc-airco-note').textContent=`Nu heeft naar schatting ${nu}% van de woningen hier een vaste airco (CBS, bezit per provincie, bijgewerkt tot 2026). Per buurt is dat niet bekend. Extra airco's zijn gelijk verdeeld over alle woningen. Koelen: hoe warmer het afgelopen etmaal was, hoe meer stroom. Dat volgt uit de vraag in woonbuurten tijdens de hittegolf van juni 2026. Ook de airco's van nu koelen op warme dagen. Verwarmen: alleen in woningen met een cv-ketel. Een vaste airco levert daar gemiddeld 18% van de warmte (CBS), vooral tussen 15 en 23 uur (TNO). Dat deel is het minst zeker; zet het vinkje uit om alleen het koelen te zien.`}
function renderIso(sc){const W=woningen(),nw=W.reduce((t,o)=>t+o.aantal,0),pct=v=>nf.format(nw?v/nw*100:0)+'%',som=f=>W.reduce((t,o)=>f(o)?t+o.aantal:t,0),naam=l=>l==='EFG'?'E–G':l;
 $('#sc-iso').value=sc.iso||'';$('#sc-isp-w').hidden=!sc.iso;$('#sc-isp').value=isoDeel(sc);$('#sc-isp-o').textContent=isoDeel(sc)+'%';
 const min=(a,b)=>nf.format((1-SPEC[b]/SPEC[a])*100)+'%',warm=l=>W.reduce((t,o)=>t+SPEC[klas(o,l(o))]*(o.wf||1)*o.m2*o.aantal,0),oud=o=>o.lab0||o.label;
 $('#sc-iso-note').textContent=`Een beter label verlaagt de warmtevraag, en een warmtepomp werkt er zuiniger door. In de netbelasting zie je dat alleen bij gebouwen met een warmtepomp of elektrische verwarming. De slechtst geïsoleerde en oudste gebouwen gaan eerst, elk blok in zijn geheel. Hoeveel het scheelt, volgt uit het werkelijke gasverbruik per label: van E–G naar B ${min('EFG','B')} minder warmte, van D naar B ${min('D','B')} en van C naar B ${min('C','B')}. Nu in deze buurt: ${LORD.map(l=>[l,som(o=>oud(o)===l)]).filter(x=>x[1]).map(([l,n])=>`${naam(l)} ${pct(n)}`).join(', ')}.`;
 const uit=$('#sc-iso-uit');uit.hidden=!sc.iso;if(!sc.iso)return;const n=som(o=>o.lab0),m=metDak().filter(o=>o.lab0&&TYPES[o.type].cat==='u').length,el=som(o=>o.verw!=='gas'&&o.verw!=='warmtenet');
 uit.textContent=!metDak().some(o=>lr(oud(o))>lr(sc.iso))?`Alle gebouwen hebben al minstens label ${sc.iso}.`:`${nf.format(n)} van ${nf.format(nw)} woningen${m?` en ${nf.format(m)} ${m>1?'andere gebouwen':'ander gebouw'}`:''} naar label ${sc.iso}. De woningen vragen samen ${nf.format((1-warm(o=>o.label)/warm(oud))*100)}% minder warmte.`+
  (n&&el<nw*.1?` In de netbelasting zie je dat pas met warmtepompen; nu verwarmt ${pct(el)} van de woningen elektrisch.`:'')}
// keuze voor een ElaadNL-scenario onder de EV-schuif
function renderOl(sc){const ol=OLB&&sc.ol;$('#ol-w').hidden=!OLB;$('#ol-s').value=ol?ol.s:'';$('#ol-j-w').hidden=!ol;$('#ol-uit').hidden=!ol;if(!ol)return;$('#ol-j').value=ol.j;const r=olCijfers(ol);
 const wat=`ElaadNL ${ol.j} ${ol.s}`;$('#sc-ev-o').textContent=r.pct==null?wat:`${r.pct}% (${wat})`;
 $('#ol-uit').textContent=(r.pct==null?`${nf.format(Math.round(r.ev))} volledig elektrische auto's en ${nf.format(Math.round(r.ph))} plug-in hybrides. Het totaal aantal auto's is hier onbekend.`:`${r.pct}% van de auto's is volledig elektrisch (${nf.format(Math.round(r.ev))} van circa ${nf.format(Math.round(r.T))})${r.pph?`, plus ${r.pph}% plug-in hybride`:''}.`)+(r.n>1?` Gewogen gemiddelde van ${r.n} buurten.`:'')}
// ElaadNL rekent in het hele Liander-gebied met 1,7 tot 2,1 MWh thuis en openbaar per stekkerauto; in 4% van de woningen, vooral in het buitengebied, met minder dan een derde daarvan
const OL_MWH=1.8,olWeinig=r=>{const e=r.lw/(r.ev+r.ph);return r.ev+r.ph>=5&&e<OL_MWH/2?`Let op: ElaadNL rekent hier met weinig laden bij de woningen, ${e.toLocaleString('nl-NL',{maximumFractionDigits:1})} MWh per stekkerauto per jaar tegen gemiddeld ${nf1.format(OL_MWH)} in het Liander-gebied. Dat komt vooral in het buitengebied voor. De belasting valt dan waarschijnlijk te laag uit. `:''};
function olTekst(ol){const n={thuis:0,straat:0,werk:0};let r=olCijfers(ol);for(const o of state.objs)if(o.lp>0&&o.src&&o.type!=='laadplein'&&n[pattern(o)]!=null)n[pattern(o)]+=o.lp*o.evkwh/1000;const v=x=>nf.format(Math.round(x));
 return`Scenario ${ol.s} voor ${ol.j} uit de ElaadNL Outlook Mobiliteit (december 2026), personen- en bestelauto's. Erbij ten opzichte van nu: ${v(n.straat)} MWh openbaar, ${v(n.thuis)} MWh thuis en ${v(n.werk)} MWh op het werk per jaar. Woningen naar aantal, werk naar vloeroppervlak. Thuisladen gaat eerst naar woningen waar een auto op eigen grond past. ${olWeinig(r)}Niet meegerekend, voor de hele buurt${r.n>1?' (alle buurten samen)':''}: ${v(r.rest)} MWh bij winkels en snelladers en ${v(r.depot)} MWh voor bestelauto's en trucks op depots en laadpleinen. Percentage: het totaal aantal auto's groeit in een rechte lijn van het CBS-cijfer naar het aantal van ElaadNL in 2050 (aanname).`}
const kiesOl=()=>{const s=$('#ol-s').value;if(!state.scen)state.scen=scenDefaults();if(s)state.scen.ol={s,j:+$('#ol-j').value||2035};else delete state.scen.ol;const r=s&&olCijfers(state.scen.ol);scenChange('ev',!s?scenDefaults().ev:r.pct??state.scen.ev)};
$('#ol-s').onchange=kiesOl;$('#ol-j').onchange=kiesOl;
const mixNu=()=>state.scen&&state.scen.w||heel(mixVan(o=>o.verw),100);
function renderMix(){const box=$('#sc-mix'),echt=mixVan(o=>o.verw),tot=MIX.reduce((t,k)=>t+echt[k],0);box.hidden=!tot;if(!state.buurt||!tot)return;
 const w=mixNu(),h=heel(mixVan(o=>o.verw0||o.verw),100),naam=Object.fromEntries(VERW),af=MIX.filter(k=>Math.abs(echt[k]/tot*100-w[k])>=1.5);
 $('#mx-bar').innerHTML=MIX.filter(k=>w[k]).map(k=>`<i style="flex:${w[k]};background:var(--w-${k})"></i>`).join('');$('#mx-bar').setAttribute('aria-label',MIX.filter(k=>w[k]).map(k=>naam[k]+' '+w[k]+'%').join(', '));
 for(const k of MIX){const r=box.querySelector(`[data-w=${k}]`),m=r.closest('.mx');r.value=w[k];r.setAttribute('aria-valuetext',`${w[k]}%, nu ${h[k]}%`);m.style.setProperty('--nu',h[k]/100);
  m.querySelector('b').textContent=w[k]+'%';m.querySelector('small').textContent=w[k]===h[k]?'':`nu ${h[k]}%`}
 $('#mx-0').hidden=!state.objs.some(o=>o.verw0&&o.verw!==o.verw0)&&MIX.every(k=>w[k]===h[k]);
 $('#mx-af').textContent=af.length?`Een blok gaat in zijn geheel over. In het model wordt het: ${af.map(k=>`${naam[k].toLowerCase()} ${nf.format(echt[k]/tot*100)}%`).join(', ')}.`:'';
 $('#mx-note').textContent=`Samen altijd 100% van ${nf.format(tot)} woning${tot>1?'en':''}. Schuif je een optie omhoog, dan gaat dat eerst van de cv-ketels af. Warmtepompen komen eerst in de best geïsoleerde woningen${state.scen&&state.scen.iso?' (na het isoleren)':''}, een warmtenet eerst in de grootste flats. `+
  (state.buurt.start&&state.buurt.start.verw?'Het streepje is de huidige verdeling volgens het CBS (2025); welk gebouw welke verwarming heeft, is geschat.':'Het streepje is de verdeling bij het importeren: warmtepomp vanaf bouwjaar 2015, de rest een cv-ketel.')}
let scT;const scenChange=(k,v)=>{if(!state.scen)state.scen=scenDefaults();state.scen[k]=v;applyScen(k);renderScen();clearTimeout(scT);scT=setTimeout(()=>{commit();state.objs.forEach(build);recompute()},120)};
$('#sc-ev').oninput=e=>{if(state.scen)delete state.scen.ol;scenChange('ev',+e.target.value)};
$('#sc-iso').onchange=e=>{const v=e.target.value;if(v&&!(state.scen&&state.scen.iso)){if(!state.scen)state.scen=scenDefaults();delete state.scen.isp}scenChange('iso',v||undefined)};
$('#sc-kook').oninput=e=>scenChange('kook',+e.target.value);
$('#sc-airco').oninput=e=>scenChange('airco',+e.target.value);
$('#sc-acv').onchange=e=>scenChange('acv',e.target.checked?undefined:0);
$('#sc-isp').oninput=e=>scenChange('isp',+e.target.value);
$('#mx-rijen').innerHTML=VERW.map(([k,l])=>`<label class="mx" style="--c:var(--w-${k})"><span>${l}</span><small></small><b></b><span class="mxs"><input type="range" min="0" max="100" step="1" data-w="${k}"><i></i></span></label>`).join('');
/* Buurtbatterij vanuit het paneel: één gewoon batterij-object met o.bb = 1. Zonder doel zoekt recompute het laagste haalbare doel. */
$('#bb-strat').innerHTML=FIELDS.bstrat.o.map(([v,l])=>`<option value="${v}">${l}</option>`).join('');
const bbat=()=>state.objs.find(o=>o.bb);
function bbPlek(t){const m=Math.floor(N/2),i=t?t.i:m,j=t?t.j:m;return freeNear(i,j)||[i,j]}
function renderBat(){const o=bbat(),r=$('#bb-kwh'),mx=Math.max(+(o&&o.kwh)||0,clamp(Math.round((state.trafo||400)*2/500)*500,1000,20000));r.max=mx;if(document.activeElement!==r)r.value=o?o.kwh:0;
 $('#bb-o').textContent=o?`${nf.format(o.kwh)} kWh`:'geen';$('#bb-meer').hidden=!o;if(!o)return;const set=(e,v)=>{if(document.activeElement!==e)e.value=v};
 set($('#bb-kw'),o.kw);set($('#bb-doel'),+o.doel>0?o.doel:'');$('#bb-doel').closest('.fld').hidden=o.bstrat!=='piek';$('#bb-strat').value=o.bstrat;const T=trafos().filter(t=>t.id!==NIEUW);$('#bb-trafo-w').hidden=T.length<2;$('#bb-trafo').innerHTML=T.map(t=>`<option value="${esc(t.id)}"${t.id===o.msr?' selected':''}>${esc(t.name)}</option>`).join('');
 $('#bb-uit').textContent=o.bstrat==='piek'&&R.bdoel?`Houdt de buurt onder ${nf.format(R.bdoel)} kW (kwartierreeks).`:''}
const bbKlaar=o=>{build(o);tint();clearTimeout(scT);scT=setTimeout(()=>{commit();recompute();if(sel===o.id)renderEditor()},120)};
$('#bb-kwh').oninput=e=>{const v=+e.target.value;let o=bbat();$('#bb-o').textContent=v?`${nf.format(v)} kWh`:'geen';
 if(!v){if(o){state.objs=state.objs.filter(x=>x!==o);if(groups[o.id]){weg(groups[o.id]);delete groups[o.id];teken()}if(sel===o.id)select(null);clearTimeout(scT);scT=setTimeout(()=>{commit();recompute()},120)}return}
 if(!o){const zw=R?R.TR.filter(r=>r.t.id&&r.t.id!==NIEUW).sort((a,b)=>(b.t.cap?b.mx/b.t.cap:0)-(a.t.cap?a.mx/a.t.cap:0))[0]:null,t=zw&&zw.t,[i,j]=bbPlek(t);o=Object.assign({id:nextId(),type:'batterij',i,j},TYPES.batterij.d,{name:'Buurtbatterij',bb:1,kwh:v,kw:Math.max(1,Math.round(v/4)),doel:0});if(t)o.msr=t.id;state.objs.push(o)}
 else{o.kw=Math.max(1,Math.round(o.kw*v/o.kwh));o.kwh=v}
 bbKlaar(o)};
$('#bb-kw').onchange=e=>{const o=bbat(),v=+e.target.value;if(o&&v>0){o.kw=clamp(v,1,10000);bbKlaar(o)}};
$('#bb-doel').onchange=e=>{const o=bbat();if(o){o.doel=Math.max(0,+e.target.value||0);bbKlaar(o)}};
$('#bb-strat').onchange=e=>{const o=bbat();if(o){o.bstrat=e.target.value;bbKlaar(o)}};
$('#bb-trafo').onchange=e=>{const o=bbat(),t=o&&tById(e.target.value);if(t){o.msr=t.id;[o.i,o.j]=bbPlek(t);bbKlaar(o)}};
let mixB=null; // verdeling aan het begin van één schuifbeweging, zodat terugschuiven alles terugzet
$('#sc-mix').addEventListener('input',e=>{const k=e.target.dataset.w;if(!k)return;mixB=mixB||mixNu();scenChange('w',schuif(mixB,k,+e.target.value))});
for(const t of['change','pointerup','focusout'])$('#sc-mix').addEventListener(t,()=>{mixB=null});
$('#mx-0').onclick=()=>{mixB=null;scenChange('w',undefined)};
$('#sc-pv').oninput=e=>scenChange('pv',+e.target.value);
$('#sc-zk').onchange=e=>{const sc=state.scen||(state.scen=scenDefaults()),nu=sc.pv===pvStand().stap;sc.zk=+e.target.value;scenChange('pv',nu?pvStand().stap:sc.pv)}; // staat de schuif op nu, dan blijft hij daar
$('#bmap').onclick=()=>{if(!GEO())return;const v=!BuurtGeo.overlayOn();BuurtGeo.setOverlay(v,state);$('#bmap').setAttribute('aria-pressed',v)};$('#tmap').onclick=()=>setCmode('trafo');
function renderTrafos(){const sec=$('#trafos'),T=trafos();$('#th-rw').hidden=!rwAan;$('#tmap').hidden=!T.length;sec.hidden=!T.length;if(!T.length||!R)return;
 const rows=[...R.TR].sort((a,b)=>(b.t.cap?b.mx/b.t.cap:0)-(a.t.cap?a.mx/a.t.cap:0));
 $('#trafo-rows').innerHTML=rows.map(r=>{const c=+r.t.cap||0,l=c?r.mx/c*100:0,col=r.t.id?tCol(r.t):'#b0b6bf';return`<tr data-t="${esc(r.t.id)}"><td><span class="sw" style="background:${col}"></span>${esc(r.t.name)}</td><td>${r.no} / ${nf.format(r.nw)}</td><td>${nf.format(r.vpk)}</td><td>${nf.format(r.plan)}</td>${rwAan?`<td>${nf.format(r.rw.pk)}</td>`:''}<td>${r.t.pk?nf.format(r.t.pk):'–'}</td><td>${c?nf.format(c):'–'}</td><td>${nf.format(r.ex)}</td><td>${c?`<span class="lb"><i style="width:${Math.min(100,l)}%;background:${l>100?'var(--bad)':l>80?'var(--nbl)':'var(--blue)'}"></i></span>${nf.format(l)}%`:'–'}</td></tr>`}).join('');
 if(R.klanten.n)$('#trafo-rows').insertAdjacentHTML('beforeend',`<tr style="cursor:default"><td><span class="sw" style="background:#b0b6bf"></span>Eigen klanttrafo's (tellen niet mee)</td><td>${nf.format(R.klanten.n)} / 0</td><td>${nf.format(R.klanten.pk)}</td>${rwAan?'<td>–</td>':''}<td>–</td><td>–</td><td>–</td><td>${nf.format(R.klanten.ex)}</td><td></td></tr>`);
 $('#kgrens').value=KGRENS();if(selT)$('#trafo-rows').querySelectorAll('tr[data-t]').forEach(x=>x.classList.toggle('gekozen',x.dataset.t===selT));
 const nT=T.filter(t=>t.id!==NIEUW).length,ov=rows.filter(r=>r.t.cap&&r.mx>r.t.cap),over=ov.length,oa=ov.filter(r=>r.plan>r.t.cap).length,ot=ov.filter(r=>r.ex>r.t.cap).length,on=T.filter(t=>t.id!==NIEUW&&!t.cap).length;$('#trafo-sub').textContent=((over?`${over} van de ${nT} trafo's ${over>1?'komen':'komt'} in het model boven ${over>1?'hun':'de'} capaciteit: ${oa} door afname (planningspiek), ${ot} door teruglevering.`:nT>on?`${on?'De':'Alle'} ${nT-on} trafo's ${on?'met een bekende capaciteit ':''}blijven in het model binnen hun capaciteit.`:nT?'':'Van deze nieuwbouw is nog geen trafo bekend.')+(on?` Van ${on} trafo${on>1?"'s":''} is de capaciteit niet bekend.`:'')).trim()}
$('#trafo-rows').addEventListener('click',e=>{const r=e.target.closest('tr');if(r&&r.dataset.t){if(selT===r.dataset.t){select(null);return}selectT(r.dataset.t);window.scrollTo({top:0,behavior:'smooth'})}});
$('#kgrens').addEventListener('change',e=>{const v=parseFloat(e.target.value);if(v>=0){state.kgrens=v;commit();recompute()}});
$('#trafo').addEventListener('input',e=>{const v=parseFloat(e.target.value);if(v>0){state.trafo=v;schedule()}});$('#trafo').addEventListener('change',commit);
$('#strat').addEventListener('change',e=>{state.strat=e.target.value;syncControls();commit();recompute()});
$('#ths').addEventListener('input',e=>{$('#ths-o').textContent=e.target.value+'%'});
$('#ths').addEventListener('change',e=>{state.thst=slimKeus();state.ths=+e.target.value;syncControls();commit();recompute()});
$('#thst').addEventListener('change',e=>{state.ths=thsNu();state.thst=e.target.value;syncControls();commit();recompute()});
$('#nbkw').addEventListener('change',e=>{const v=parseFloat(e.target.value);if(v>=0){state.nbkw=v;commit();recompute()}});
function undo(){if(hist.length<2)return;const{aan,k,speelt}=TL;hist.pop();setState(JSON.parse(hist[hist.length-1]),false);save();if(aan)tlAan().then(()=>{if(TL.aan){TL.k=Math.min(k,TL.n-1);tlSpeel(speelt)}})}
$('#undo').onclick=undo;
$('#reset').onclick=()=>setState(SAMPLE());
$('#clear').onclick=()=>setState({v:2,n:8,trafo:400,...stuur(),objs:[]});
document.addEventListener('keydown',e=>{const inField=/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName);
 if(e.key==='Escape'){moving=false;setTool(null);if(selT)select(null)}
 else if((e.ctrlKey||e.metaKey)&&e.key==='z'&&!inField){e.preventDefault();undo()}
 else if((e.key==='Delete'||e.key==='Backspace')&&!inField&&sel){e.preventDefault();del()}});
$('#jdet').addEventListener('toggle',()=>{if($('#jdet').open)$('#json').value=JSON.stringify(state)});
$('#copy').onclick=async()=>{$('#json').value=JSON.stringify(state);try{await navigator.clipboard.writeText($('#json').value);$('#jmsg').textContent='Gekopieerd.'}catch(e){$('#json').select();$('#jmsg').textContent='Selecteer en kopieer handmatig.'}};
$('#load').onclick=()=>{try{const s=JSON.parse($('#json').value);if(!Array.isArray(s.objs))throw 0;laadOm(warmteOm(s));const n=clamp(+s.n||8,4,s.geo?GMAX:28);
 s.objs=s.objs.filter(o=>TYPES[o.type]).map((o,k)=>Object.assign({},TYPES[o.type].d,o,{id:+o.id||1000+k,i:clamp(+o.i|0,0,n-1),j:clamp(+o.j|0,0,n-1),name:String(o.name||TYPES[o.type].l).slice(0,60)}));
 setState({v:2,n:s.geo?clamp(+s.n||8,4,GMAX):n,geo:s.geo&&Array.isArray(s.geo.poly)?s.geo:undefined,trafo:+s.trafo||400,strat:STRATS.some(x=>x[0]===s.strat)?s.strat:'ongestuurd',nbkw:+s.nbkw||4,ths:s.ths!=null&&isFinite(+s.ths)?clamp(+s.ths,0,100):undefined,thst:SLIM.some(x=>x[0]===s.thst)?s.thst:undefined,kgrens:s.kgrens!=null&&isFinite(+s.kgrens)?+s.kgrens:undefined,scen:leesScen(s.scen),buurt:s.buurt,grid:s.grid,trafos:Array.isArray(s.trafos)?s.trafos.map(t=>({id:String(t.id),name:String(t.name||'Trafo').slice(0,60),cap:+t.cap||0,nbl:+t.nbl||0,pk:+t.pk||0,i:clamp(+t.i|0,0,n-1),j:clamp(+t.j|0,0,n-1),src:String(t.src||'').slice(0,80)})):[],objs:s.objs});$('#jmsg').textContent='Geladen.'}
 catch(e){$('#jmsg').textContent='Dit is geen geldige buurt-JSON.'}};
new MutationObserver(applyTheme).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change',applyTheme);
const chartRo=new ResizeObserver(()=>{drawWeek();drawLdc()});chartRo.observe($('#f-week'));chartRo.observe($('#f-ldc'));

/* ---------- import uit BAG + CBS (PDOK) ---------- */
const LS='https://api.pdok.nl/bzk/locatieserver/search/v3_1/free',BAG='https://api.pdok.nl/kadaster/bag/ogc/v2/collections/',
 CBS=y=>`https://api.pdok.nl/cbs/wijken-en-buurten-${y}/ogc/v1/collections/buurten/items`;
// gebruiksdoel -> [type, profiel, naam, code in verbruik/ (buurtlab-data), eigen kental]. 'Overig' is vooral garagebox, berging en nutsgebouw; 20 kWh/m² is een aanname
const OVERIG='overige gebruiksfunctie',UTIL={winkelfunctie:['winkel','winkel','Winkels','w'],bijeenkomstfunctie:['kantoor','sport','Bijeenkomst','b'],kantoorfunctie:['kantoor','kantoor','Kantoren','k'],gezondheidszorgfunctie:['kantoor','kantoor','Zorg','z'],
 onderwijsfunctie:['kantoor','onderwijs','School','o'],logiesfunctie:['kantoor','logies','Logies','l'],sportfunctie:['kantoor','sport','Sport','s'],celfunctie:['kantoor','logies','Cellen','c'],industriefunctie:['fabriek','industrie','Bedrijven','i'],
 [OVERIG]:['fabriek','industrie','Garage of opslag','v',20]},utilM2=(gd,m2)=>UTIL[gd][4]||kental(UTIL[gd][1],m2);
// soort gebruiker achter een grote aansluiting, uit Overture Places en TOP10NL (code in verbruik/, tools/grootverbruik.py)
const SOORT={d:'Datacenter',m:'Supermarkt',h:'Hotel',z:'Ziekenhuis',b:'Zwembad',r:'Horeca',u:'Hoger onderwijs',o:'Opslag of transport',p:'Productiebedrijf',a:'Autobedrijf',g:'Woon- of bouwwinkel',k:'Kerk',s:'Kas'};
let EVM=null;
async function evData(){if(!EVM){try{EVM=(await (await fetch('profielen/ev_msr.json')).json()).filter(r=>r[4]>0)}catch(e){EVM=[]}}return EVM}
function evLocal(polys){if(!EVM||!EVM.length)return null;let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(const p of polys)for(const[x,y]of p[0]){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
 let m=EVM.filter(r=>r[0]>=x0&&r[0]<=x1&&r[1]>=y0&&r[1]<=y1&&inPolys([r[0],r[1]],polys));
 if(m.length<2){const d=.006;m=EVM.filter(r=>r[0]>=x0-d&&r[0]<=x1+d&&r[1]>=y0-d&&r[1]<=y1+d)}if(!m.length)return null;
 const ev=m.reduce((s,r)=>s+r[3],0),cars=m.reduce((s,r)=>s+r[4],0),u=m.filter(r=>r[2]<100&&r[2]>=10),apa=u.length&&u.reduce((s,r)=>s+r[2],0)>0?clamp(u.reduce((s,r)=>s+r[4],0)/u.reduce((s,r)=>s+r[2],0),.2,2.5):.95;
 return{n:m.length,ev,cars,share:cars>0?ev/cars:0,apa}}
const RIVM='https://data.rivm.nl/geo/nl/wfs';
const mapLab=v=>{v=String(v||'').toUpperCase().trim();return /^A\+/.test(v)?'A+':v==='A'?'A':v==='B'?'B':v==='C'?'C':v==='D'?'D':/^[EFG]$/.test(v)?'EFG':null};
// zonder geregistreerd label: woningen zonder label vragen evenveel warmte als woningen met dit label (tools/gaslabel.py)
const labelFromYear=y=>!y||y<1946?'D':y<1975?'C':y<1992?'B':y<2015?'A':'A+';
const ist=t=>{$('#imp-st').textContent=t};
async function getJSON(u){const r=await fetch(u,{headers:{Accept:'application/geo+json, application/json'}});if(!r.ok)throw new Error('HTTP '+r.status+' van '+new URL(u).host);return r.json()}
async function allItems(u,lab){let out=[],p=0;while(u&&p<60){const j=await getJSON(u);out=out.concat(j.features||[]);ist(`${lab}: ${nf.format(out.length)} opgehaald…`);const nx=(j.links||[]).find(l=>l.rel==='next');u=nx?nx.href:null;p++}return out}
const inRing=(pt,r)=>{let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const[xi,yi]=r[i],[xj,yj]=r[j];if((yi>pt[1])!==(yj>pt[1])&&pt[0]<(xj-xi)*(pt[1]-yi)/(yj-yi)+xi)c=!c}return c};
const inPolys=(pt,polys)=>polys.some(p=>inRing(pt,p[0])&&!p.slice(1).some(h=>inRing(pt,h)));
const pid=s=>{const m=String(s).match(/\d{16}/);return m?m[0]:String(s)};
let pick_=null,sugT,niveau='buurt';
$('#imp-q').addEventListener('input',e=>{const q=e.target.value.trim();pick_=null;$('#imp-go').disabled=true;clearTimeout(sugT);if(niveau==='msr'){zoekMsr(q);return}
 const m=q.toUpperCase().match(/^BU[0-9A-Z]{8}$/);if(m){$('#imp-sug').innerHTML=inLi(m[0])?'':'<p class="note">Deze buurt ligt buiten het Liander-gebied.</p>';if(!inLi(m[0]))return;choose({code:m[0],naam:m[0],gemeente:''},true);return}
 if(q.length<3){$('#imp-sug').innerHTML='';return}
 sugT=setTimeout(async()=>{try{const j=await getJSON(`${LS}?q=${encodeURIComponent(q)}&fq=type:buurt&fl=weergavenaam,buurtcode,buurtnaam,gemeentenaam&rows=100`);if(q!==e.target.value.trim())return; // hier filteren: een lange lijst gemeenten maakt PDOK traag
  const docs=((j.response&&j.response.docs)||[]).filter(d=>inLi(d.buurtcode||'')).slice(0,8);
  $('#imp-sug').innerHTML=docs.map((d,k)=>`<button type="button" role="option" aria-selected="false" data-k="${k}">${esc(d.buurtnaam||d.weergavenaam)}<small>${esc(d.gemeentenaam||'')} · ${esc(d.buurtcode||'')}</small></button>`).join('')||`<p class="note">Geen buurt gevonden in het Liander-gebied.</p>`;
  $('#imp-sug').onclick=ev=>{const b=ev.target.closest('button');if(!b)return;const d=docs[+b.dataset.k];
   $('#imp-sug').querySelectorAll('button').forEach(x=>x.setAttribute('aria-selected',x===b));choose({code:d.buurtcode,naam:d.buurtnaam||d.weergavenaam,gemeente:d.gemeentenaam||''},true)}}
  catch(err){$('#imp-sug').innerHTML=`<p class="note">Zoeken lukt niet (${esc(err.message)}). Vul de buurtcode in, bijv. BU0363AF02.</p>`}},250)});
// zoeken op stationsnummer of straat, zonder server
async function zoekMsr(q){if(q.length<2){$('#imp-sug').innerHTML='';return}const L=await msrData(),k=s=>s.toLowerCase().replace(/\s/g,''),z=k(q),r=L.filter(m=>k(m.naam).includes(z)).slice(0,8);
 $('#imp-sug').innerHTML=r.map(m=>`<button type="button" role="option" aria-selected="false" data-m="${esc(m.id)}">MSR ${esc(m.naam)}<small>${nf.format(m.won)} woningen</small></button>`).join('')||'<p class="note">Geen MSR gevonden in de geladen gemeenten. Kies hierboven een andere gemeente of verschuif de kaart.</p>';
 $('#imp-sug').onclick=ev=>{const b=ev.target.closest('button');if(!b)return;$('#imp-sug').querySelectorAll('button').forEach(x=>x.setAttribute('aria-selected',x===b));kiesMsr(L.find(m=>m.id===b.dataset.m),true)}}
$('#imp-go').onclick=async()=>{if(!pick_)return;const b=$('#imp-go');b.disabled=true;
 if(pick_.polys){try{const s=await importMsr(pick_,{evm:$('#imp-evm').value,evp:+$('#imp-evp').value||0,wp:$('#imp-wp').checked});setState(s);ist(`Klaar: ${s.buurt.naam}, ${s.objs.length} blokken uit ${s.buurt.codes.length} buurt${s.buurt.codes.length>1?'en':''}.`);showTab('lab')}
  catch(err){ist('Importeren mislukt: '+err.message)}b.disabled=false;return}
 try{const s=await importBuurt(pick_,{evm:$('#imp-evm').value,evp:+$('#imp-evp').value||0,wp:$('#imp-wp').checked,geo:!!($('#imp-geo')&&$('#imp-geo').checked)});setState(s);ist(`Klaar${s.buurt.pakket?' (uit buurtpakket)':''}: ${nf.format(s.buurt.vbo)} verblijfsobjecten samengevoegd tot ${s.objs.length} blokken op een grid van ${s.n}×${s.n}, ${s.trafos.length} trafo's. `+(s.buurt.lab==null?'Energielabels konden niet worden opgehaald; alle labels zijn geschat uit het bouwjaar. ':`Geregistreerde energielabels gevonden voor ${nf.format(s.buurt.lab)} panden. `)+
  (s.buurt.ev.mode==='pct'?`Elektrische auto's: scenario ${s.buurt.ev.pct}% van ${nf1.format(s.buurt.ev.apa)} auto per adres.`:`Elektrische auto's: ${nf1.format(s.buurt.ev.share*100)}% van de auto's (${EV_BRON[s.buurt.ev.bron]}).`)+(s.buurt.ev.palen?` ${nf.format(s.buurt.ev.palen)} openbare laadpalen (Liander) op hun eigen plek en trafo.`:'')+` Auto's per woning: ${s.buurt.ev.apa.toLocaleString('nl-NL',{maximumFractionDigits:2})} (${s.buurt.ev.apaBron==='cbs'?'CBS':s.buurt.ev.apaBron==='slimladen'?'SlimLaden':'landelijk'}).`+(s.buurt.start?` Startsituatie volgens CBS 2024: ${[s.buurt.start.verw&&'verwarming',s.buurt.start.kwh&&'elektriciteit',s.buurt.start.wf&&'warmtevraag (factor '+s.buurt.start.wf.toLocaleString('nl-NL')+')'].filter(Boolean).join(', ')||'geen bruikbare cijfers'}.`:' Geen CBS-cijfers: kentallen gebruikt.')+(s.buurt.reg?' Stroomverbruik per pand uit het aansluitingenregister van Liander.':'')+(s.buurt.zon==='liander'?` Zonnepanelen: ${nf.format(Math.round(s.objs.reduce((t,o)=>t+(+o.pv||0),0)))} kWp, uit de teruglevering per postcode van Liander${(f=>f?` en ${nf.format(f)} kWp daarvan van grote daken, geteld op luchtfoto's`:'')(Math.round(s.objs.reduce((t,o)=>t+(o.zf?+o.pv||0:0),0)))}.`:'')+(s.buurt.geo?` Kaartlagen: ${nf.format(s.buurt.geo.n)} gebouwvormen uit 3DBAG`+(s.buurt.geo.bgt?', wegen en water uit de BGT':'')+(s.buurt.geo.plan?', bouwvlakken uit de bestemmingsplannen':'')+'.'+(s.buurt.geo.msg?' Let op: '+s.buurt.geo.msg+'.':''):''));showTab('lab')}
 catch(err){ist('Importeren mislukt: '+err.message+(location.protocol==='file:'?' Open Energie Buurtlab via een webserver.':' Werkt het hier niet, gebruik dan rickwol.github.io/buurtlab.'))}
 b.disabled=false};
const PACKS=window.BUURTLAB_PACKS||'https://rickwol.github.io/buurtlab-data/pakketten/';
// alle bestanden per buurt, MSR en gemeente staan in de repo buurtlab-data, naast de pakketten
const DATA=PACKS.replace(/pakketten\/$/,'');
// GitHub Pages laat ongeveer 1 GB per site toe: de gemeenten zijn verdeeld over buurtlab-data en -2, -3 en -4 (rep in profielen/liander.json)
const dataVan=code=>{const k=LI&&LI.rep&&LI.rep[code.slice(2,6)];return k?DATA.replace('/buurtlab-data/',`/buurtlab-data-${k}/`):DATA};
// RVO 'Kansrijke daken': per pand het aantal belemmeringen (zon/<buurtcode>.json in buurtlab-data)
let ZON=null,ZONcode=null;
const zonCode=b=>b.codes?b.codes.join():b.code; // één of meer buurtcodes met komma's
async function loadZon(code){if(!code||ZONcode===code)return ZON;ZONcode=code;ZON=null;
 const L=(await Promise.all(code.split(',').map(async c=>{try{const r=await fetch(dataVan(c)+'zon/'+encodeURIComponent(c)+'.json');if(r.ok){const j=await r.json();if(j&&j.v===1)return j}}catch(e){}return null}))).filter(Boolean);
 if(ZONcode!==code)return ZON;if(L.length)ZON={...L[0],p:Object.assign({},...L.map(j=>j.p))};if(state&&state.buurt&&zonCode(state.buurt)===code)renderScen();return ZON}
// pakketten staan gecomprimeerd (.json.gz); GitHub Pages stuurt ze als binair bestand, dus zelf uitpakken
async function getPack(code){if(window.BUURTLAB_NOPACK)return null;try{const r=await fetch(dataVan(code)+'pakketten/'+encodeURIComponent(code)+'.json.gz');if(!r.ok)return null;
 const buf=new Uint8Array(await r.arrayBuffer());let txt;
 if(buf[0]===0x1f&&buf[1]===0x8b)txt=await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text();else txt=new TextDecoder().decode(buf);
 const j=JSON.parse(txt);return j&&j.v===1?j:null}catch(e){return null}}
// compacte invoer voor buildFromBag (zelfde velden als de BAG-API, afgerond op ~1 cm)
function packInputs(f,vbos,pands,labels){const R7=v=>Math.round(v*1e7)/1e7,rr=g=>g&&g.type==='Polygon'?{type:'Polygon',coordinates:g.coordinates.map(r=>r.map(([x,y])=>[R7(x),R7(y)]))}:g&&g.type==='MultiPolygon'?{type:'MultiPolygon',coordinates:g.coordinates.map(p=>p.map(r=>r.map(([x,y])=>[R7(x),R7(y)])))}:null;
 const u2p={};for(const p of pands)if(p.id!=null)u2p[String(p.id)]=pid((p.properties||{}).identificatie);
 const V=vbos.map(v=>{const p=v.properties||{},ph=p['pand.href'],ps=Array.isArray(p.pand)?p.pand:p.pand?[p.pand]:ph?(Array.isArray(ph)?ph:[ph]).map(h=>u2p[String(h).split('/').pop()]||String(h)):[];
  const c=v.geometry&&v.geometry.coordinates;return{properties:{status:p.status,oppervlakte:p.oppervlakte,gebruiksdoel:p.gebruiksdoel,openbare_ruimte_naam:p.openbare_ruimte_naam,pand:ps.map(String)},geometry:c?{type:'Point',coordinates:[R7(c[0]),R7(c[1])]}:null}});
 const Pd=pands.map(p=>{const q=p.properties||{};return{properties:{identificatie:q.identificatie,status:q.status,bouwjaar:q.bouwjaar},geometry:rr(p.geometry)}});
 return{buurt:{type:'Feature',geometry:rr(f.geometry),properties:{buurtnaam:(f.properties||{}).buurtnaam,gemeentenaam:(f.properties||{}).gemeentenaam}},vbos:V,pands:Pd,labels}}
// de RIVM-dienst verwacht de bbox in RD-meters; met graden geeft hij 0 resultaten zonder foutmelding
async function haalLabels(x0,y0,x1,y1){
 try{const c=[[x0,y0],[x1,y0],[x0,y1],[x1,y1]].map(p=>BuurtGeo.wgs2rd(...p)),X=c.map(q=>q[0]),Y=c.map(q=>q[1]);
  const bb=[Math.min(...X),Math.min(...Y),Math.max(...X),Math.max(...Y)].map(v=>v.toFixed(0)).join(',');
  const j=await getJSON(`${RIVM}?service=WFS&version=1.0.0&request=GetFeature&typeName=nl:rvo_energielabels&outputFormat=application/json&maxFeatures=50000&bbox=${bb}&propertyName=identificatie,dominant_label,aant_labels`);
  const labels={};for(const f of j.features||[]){const p=f.properties||{},l=mapLab(p.dominant_label);if(l)labels[pid(p.identificatie)]={l,n:+p.aant_labels||1}}return labels}catch(e){return null}}
/* Startsituatie per buurt: CBS Kerncijfers wijken en buurten 2025, auto's 2024 (tools/cbs_buurten.py). Onbekend = null.
   Staat een buurt er niet in, dan zijn er geen cijfers en gelden de kentallen. */
let CBSB=null;
async function cbsBuurt(code){try{CBSB=CBSB||await fetch('profielen/cbs_buurten.json?v=1').then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.json()});
  const v=CBSB.b[code];return v?Object.fromEntries(CBSB.k.map((k,i)=>[k,v[i]])):null}catch(e){return null}}
async function importBuurt(pk,opt){
 loadZon(pk.code);if(opt.cbs===undefined)opt={...opt,cbs:await cbsBuurt(pk.code)};const pack=await getPack(pk.code);if(pack)return importFromPack(pk,opt,pack);
 ist('Buurtgrens ophalen bij CBS…');let f=null;
 for(const y of[2025,2026,2024]){try{const j=await getJSON(`${CBS(y)}?f=json&buurtcode=${encodeURIComponent(pk.code)}`);if(j.features&&j.features.length){f=j.features[0];break}}catch(e){}}
 if(!f)throw new Error('buurtcode '+pk.code+' niet gevonden bij CBS.');
 const gm=f.geometry,polys=gm.type==='Polygon'?[gm.coordinates]:gm.coordinates,pr=f.properties||{};
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(const p of polys)for(const[x,y]of p[0]){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
 const bb=[x0,y0,x1,y1].map(v=>v.toFixed(6)).join(',');
 const vbos=await allItems(`${BAG}verblijfsobject/items?f=json&limit=1000&bbox=${bb}`,'Verblijfsobjecten');
 const pands=await allItems(`${BAG}pand/items?f=json&limit=1000&bbox=${bb}`,'Panden');
 await Promise.all([evData(),haalOl(pk.code)]);const evl=evLocal(polys);
 ist('Trafo\'s ophalen…');const msrs=[];{const d=.01;for(let a=Math.floor((x0-d)*20);a<=Math.floor((x1+d)*20);a++)for(let b=Math.floor((y0-d)*20);b<=Math.floor((y1+d)*20);b++){try{const r=await fetch(`${DATA}msr/${a}_${b}.json`);if(r.ok)for(const m of await r.json())msrs.push(m)}catch(e){}}}
 ist('Energielabels ophalen bij RIVM…');const labels=await haalLabels(x0,y0,x1,y1);
 ist('Gebouwen samenvoegen…');
 if(window.BUURTLAB_EXPORT)window.__buurtlab_inputs=packInputs(f,vbos,pands,labels);
 const[kop,reg]=await Promise.all([haalKoppeling(pk.code),haalVerbruik(pk.code)]);
 const s=buildFromBag({polys,vbos,pands,labels,evl,msrs,kop,reg,code:pk.code,naam:pr.buurtnaam||pk.naam,gemeente:pr.gemeentenaam||pk.gemeente,opt});
 if(s.geo&&window.BuurtGeo){const r=await BuurtGeo.load(s,ist);s.buurt.geo=r}
 return s}
async function localExtras(polys,x0,y0,x1,y1){await evData();const evl=evLocal(polys);const msrs=[];const d=.01;
 for(let a=Math.floor((x0-d)*20);a<=Math.floor((x1+d)*20);a++)for(let b=Math.floor((y0-d)*20);b<=Math.floor((y1+d)*20);b++){try{const r=await fetch(`${DATA}msr/${a}_${b}.json`);if(r.ok)for(const m of await r.json())msrs.push(m)}catch(e){}}
 return{evl,msrs}}
/* MSR-niveau: alle gebouwen aan één station, uit een of meer buurtpakketten. Elke buurt wordt gewoon opgebouwd (dus met zijn eigen CBS-cijfers)
   en daarna op het station gefilterd. De uitkomst is daardoor gelijk aan die van dezelfde trafo in de buurt. m = regel uit msr_gebieden.json */
const MSRD={}; // gemeentecode -> lijst MSR's; een gemeente wordt geladen zodra zij in beeld komt of gekozen is
function msrGem(gm){return MSRD[gm]||(MSRD[gm]=(async()=>{const r_=await fetch(`${dataVan('GM'+gm)}msr_gebieden/GM${gm}.json`);if(!r_.ok)throw new Error('HTTP '+r_.status);const j=await r_.json();return j.m.map(r=>({id:r[0],naam:r[1],lon:r[2]/1e5,lat:r[3]/1e5,cap:r[4],nbl:r[5],pk:r[6],ntr:r[7],codes:r[8],won:r[9],
  polys:r[10].map(p=>p.map(g=>{const u=[];for(let k=0;k<g.length;k+=2)u.push([(r[2]+g[k])/1e5,(r[3]+g[k+1])/1e5]);return u}))}))})().catch(e=>{delete MSRD[gm];throw e}))}
async function msrData(){await msrGem(GEBIED.gm);const L=await Promise.all(Object.values(MSRD).map(p=>p.catch(()=>[])));return L.flat()}
async function importMsr(m,opt){const delen=[];loadZon(m.codes.join());
 for(const code of m.codes){ist(`Buurtpakket ${delen.length+1} van ${m.codes.length} laden…`);const[pack,cbs]=await Promise.all([getPack(code),cbsBuurt(code)]);if(!pack)throw new Error('buurtpakket '+code+' niet gevonden.');
  const s=await bouwUitPakket({code,naam:code,gemeente:''},{...opt,cbs,geo:true},pack);delen.push({s,pack,O:s.objs.filter(o=>o.msr===m.id)})}
 const D=delen.filter(d=>d.O.length);if(!D.length)throw new Error('geen gebouwen gevonden bij deze MSR.');
 // gemeenschappelijk raster rond het voedingsgebied
 const[lon0,lat0]=m.polys[0][0][0],kx=111320*Math.cos(lat0*Math.PI/180),ky=110574,X=[],Y=[];for(const p of m.polys)for(const[lo,la]of p[0]){X.push((lo-lon0)*kx);Y.push((la-lat0)*ky)}
 const x0=X.reduce((a,b)=>Math.min(a,b))-TILE,y1=Y.reduce((a,b)=>Math.max(a,b))+TILE,span=Math.max(X.reduce((a,b)=>Math.max(a,b))-x0,y1-Y.reduce((a,b)=>Math.min(a,b))),n=clamp(Math.ceil(span/TILE)+2,8,GMAX),geo={v:1,lon0,lat0,kx,ky,x0,y1,cell:TILE,sloop:[],poly:m.polys,delen:[]};
 const objs=[],bezet=new Set(),vrij=(i,j)=>{for(let r=0;r<n;r++)for(let a=-r;a<=r;a++)for(let b=-r;b<=r;b++){if(Math.max(Math.abs(a),Math.abs(b))!==r)continue;const p=i+a,q=j+b;if(p>=0&&q>=0&&p<n&&q<n&&!bezet.has(p+','+q))return[p,q]}return[i,j]};
 D.forEach(({s,O},k)=>{const g=s.geo,f=(i,j)=>[(((g.x0+i*TILE)/g.kx+g.lon0-lon0)*kx-x0)/TILE,(y1-((g.y1-j*TILE)/g.ky+g.lat0-lat0)*ky)/TILE],kl=v=>clamp(Math.round(v),0,n-1);
  geo.delen.push({code:s.buurt.code,n:s.n,lon0:g.lon0,lat0:g.lat0,kx:g.kx,ky:g.ky,x0:g.x0,y1:g.y1});
  for(const o of O){const[a,b]=f(o.i,o.j),[i,j]=vrij(kl(a),kl(b));bezet.add(i+','+j);objs.push({...o,id:o.id+k*10000,bu:s.buurt.code,i,j,...(o.palen?{palen:o.palen.map(p=>f(...p).map(z=>Math.round(z*100)/100))}:{})})}});
 const won=d=>d.O.reduce((t,o)=>t+(o.aantal||0),0),tot=D.reduce((t,d)=>t+won(d),0),gem=k=>tot?D.reduce((t,d)=>t+won(d)*d.s.buurt.ev[k],0)/tot:D[0].s.buurt.ev[k],t0=D[0].s.trafos.find(t=>t.id===m.id),kl=v=>clamp(Math.round(v),0,n-1);
 const s={v:2,n,geo,objs,trafos:[{...t0,i:kl(((m.lon-lon0)*kx-x0)/TILE),j:kl((y1-(m.lat-lat0)*ky)/TILE)}],trafo:m.cap||CAP_ONB,...stuur(),
  buurt:{...D[0].s.buurt,gv:undefined,msr:m.id,codes:D.map(d=>d.s.buurt.code),ol:Object.assign({},...D.map(d=>d.s.buurt.ol)),naam:'MSR '+m.naam,gemeente:(D[0].pack.in.buurt.properties||{}).gemeentenaam||GEBIED.naam,ev:{...D[0].s.buurt.ev,share:gem('share'),apa:gem('apa'),palen:objs.reduce((t,o)=>t+(o.gebruik==='straat'?o.lp/2:0),0)}}};
 s.buurt.geo=BuurtGeo.loadPack(s,BuurtGeo.voegSamen(geo,n,geo.delen.map((g,k)=>({g,pk:D[k].pack.geo||{}}))));return s}
// kaartlagen opnieuw laden na het openen van de pagina
async function laadGeo(s,st){const D=s.geo.delen;
 if(D){const P=await Promise.all(D.map(d=>getPack(d.code)));if(P.every(p=>p&&p.geo))return BuurtGeo.loadPack(s,BuurtGeo.voegSamen(s.geo,s.n,D.map((g,k)=>({g,pk:P[k].geo}))))}
 else{const pk=await getPack(s.buurt&&s.buurt.code);if(pk&&pk.geo&&pk.geo.n===s.n)return BuurtGeo.loadPack(s,pk.geo)}
 return BuurtGeo.load(s,st)}
async function importFromPack(pk,opt,pack){const s=await bouwUitPakket(pk,opt,pack);
 if(s.geo&&window.BuurtGeo){if(pack.geo&&pack.geo.n===s.n){const r=BuurtGeo.loadPack(s,pack.geo);s.buurt.geo=r}else{const r=await BuurtGeo.load(s,ist);s.buurt.geo=r}}
 return s}
async function bouwUitPakket(pk,opt,pack){
 ist('Buurtpakket geladen; gebouwen samenvoegen…');const I=pack.in,f=I.buurt,gm=f.geometry,polys=gm.type==='Polygon'?[gm.coordinates]:gm.coordinates,pr=f.properties||{};
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(const p of polys)for(const[x,y]of p[0]){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
 const[{evl,msrs}]=await Promise.all([localExtras(polys,x0,y0,x1,y1),haalOl(pk.code)]);
 // pakketten van vóór de RD-reparatie bevatten geen labels: dan live ophalen
 let labels=I.labels;if(!labels||!Object.keys(labels).length){ist('Energielabels ophalen bij RIVM…');labels=await haalLabels(x0,y0,x1,y1)}
 const[kop,reg]=await Promise.all([haalKoppeling(pk.code),haalVerbruik(pk.code)]);
 // oudere pakketten zijn gemaakt met hooguit 160 vakken; de kaartlagen passen alleen op dat raster
 if(pack.geo&&pack.geo.n===160)opt={...opt,nmax:160};
 const s=buildFromBag({polys,vbos:I.vbos,pands:I.pands,labels,evl,msrs,kop,reg,code:pk.code,naam:pr.buurtnaam||pk.naam,gemeente:pr.gemeentenaam||pk.gemeente,opt});
 s.buurt.pakket=pack.gebouwd||true;return s}
/* Zet verwarming, elektriciteit (alleen zonder registerverbruik) en warmtevraag van de woningen op de CBS-cijfers van de buurt.
   Warmtenet: eerst flats van na 1960 en nieuwbouw. Overige aardgasvrije woningen: warmtepomp, nieuwste eerst. */
/* Register en CBS geven het verbruik van het net. Zonnestroom die mensen zelf gebruiken, zit daar niet in. Daarom vragen woningen met teruglevering
   op winteravonden en 's nachts per kWh van het net 1,4 keer zoveel als andere woningen (NEDU). Voor het hele verbruik telt het eigen gebruik van de
   panelen die er nu liggen dus mee: een derde van de opbrengst. Met tools/zonnepanelen.py staat het per pand in het registerbestand. Zonder dat bestand
   geldt het percentage woningen met zonnepanelen (CBS, anders 9%), met 3,5 kWp per huis en 1 kWp per appartement. */
const ZELF=1/3,zonNu=cb=>cb&&cb.zon!=null?cb.zon:9,eigenZon=(type,zon)=>ZELF*900*(type==='app'?1:3.5)*clamp(+zon||0,0,100)/100;
function ijkCbs(objs,cb,opt,reg){if(!cb)return null;const W=objs.filter(o=>TYPES[o.type].cat==='w'),tot=W.reduce((t,o)=>t+o.aantal,0);if(!tot)return null;const uit={};
 const deel=(L,pct,v)=>{let d=0;for(const o of L){if(d+o.aantal/2>tot*pct/100)continue;o.verw=v;d+=o.aantal}return d};
 if(opt.wp&&(cb.net!=null||cb.vrij!=null)){const wpOud=new Map(W.map(o=>[o,o.verw]));for(const o of W)o.verw='gas';const nieuw=(a,b)=>(b.bj||0)-(a.bj||0);
  if(cb.net==null&&cb.vrij>=20)for(const o of W)o.verw=wpOud.get(o); // warmtenet onbekend: regel op bouwjaar houden
  else{const net=cb.net||0;deel(W.slice().sort((a,b)=>((b.type==='app'&&b.bj>=1960||b.bj>=2005)-(a.type==='app'&&a.bj>=1960||a.bj>=2005))||nieuw(a,b)),net,'warmtenet');
   if(cb.vrij!=null)deel(W.filter(o=>o.verw==='gas').sort(nieuw),Math.max(0,cb.vrij-net),'wp_lucht');uit.verw=true}}
 const wp=W.reduce((t,o)=>t+(o.verw==='wp_lucht'?o.aantal:0),0)/tot;
 if(cb.kwh&&!reg){let f=clamp(cb.kwh*tot/W.reduce((t,o)=>t+kwhWoning(o.type,o.m2,o.bj)*o.aantal,0),.5,1.8);if(wp>.25)f=Math.min(f,1); // levering bevat dan ook warmtepompstroom
  for(const o of W)o.kf=Math.round((f+eigenZon(o.type,zonNu(cb))/kwhWoning(o.type,o.m2,o.bj))*1000)/1000;uit.kwh=cb.kwh}
 // gas: gemiddelde over alle woningen -> per gaswoning; min koken, 8,8 kWh/m³ en 95% rendement = nuttige warmte
 const G=W.filter(o=>o.verw==='gas'),ng=G.reduce((t,o)=>t+o.aantal,0);
 if(cb.m3>0&&cb.gas>=20&&ng){const nut=Math.max(0,cb.m3/(cb.gas/100)-37)*8.8*.95,sh=G.reduce((t,o)=>t+SPEC[klas(o)]*o.m2*o.aantal,0)/ng,dhw=G.reduce((t,o)=>t+TYPES[o.type].dhw*o.aantal,0)/ng;
  const f=clamp((nut-dhw)/sh,.3,2.5);for(const o of W)o.wf=Math.round(f*1000)/1000;uit.wf=Math.round(f*100)/100;uit.m3=Math.round(cb.m3/(cb.gas/100))}
 return uit}
/* Pand -> trafo uit het kabelmodel (tools/koppel_trafos.py). Ontbreekt de buurt, dan geldt het dichtstbijzijnde SlimLaden-adrespunt. */
async function haalKoppeling(code){try{const r=await fetch(dataVan(code)+'koppeling/'+encodeURIComponent(code)+'.json');if(r.ok){const j=await r.json();if(j&&j.v===1&&j.t.length)return j}}catch(e){}return null}
/* Stroom per pand uit het aansluitingenregister van Liander (tools/registerverbruik.py). Ontbreekt de buurt, dan gelden CBS en de kentallen. */
async function haalVerbruik(code){try{const r=await fetch(dataVan(code)+'verbruik/'+encodeURIComponent(code)+'.json');if(r.ok){const j=await r.json();if(j&&j.v===1)return j}}catch(e){}return null}
const CAP_ONB=500; // kW voor een station zonder bekende capaciteit, ongeveer het gemiddelde in Amsterdam
function buildFromBag({polys,vbos,pands,labels,evl,msrs,kop,reg,code,naam,gemeente,opt}){
 const LB=id=>labels&&labels[id],EP=reg&&reg.o?new Set(reg.o):null,zl=!!(reg&&reg.z&&reg.e),ZF=reg&&reg.f||{}; // zl: zonnepanelen per pand bekend; ZF: kWp op grote daken zonder woning, geteld op de luchtfoto
 // k: volgnummer van de trafo, lp: volgt uit laadpaaldata
 const KT=id=>{const v=kop&&kop.p[id];return v==null?null:v<0?{k:-1-v,lp:1}:{k:v,lp:0}},NW=new Set(kop&&kop.n||[]),MSP=new Set(kop&&kop.k||[]),tk=id=>{const t=KT(id);return t?{msr:NW.has(id)?NIEUW:kop.t[t.k][0],lpk:t.lp}:{}};
 const lat0=(polys[0][0].reduce((s,p)=>s+p[1],0))/polys[0][0].length,lon0=polys[0][0][0][0],kx=111320*Math.cos(lat0*Math.PI/180),ky=110574;
 const XY=([lo,la])=>[(lo-lon0)*kx,(la-lat0)*ky];
 const bad=/ingetrokken|niet gerealiseerd|ten onrechte|gesloopt/i;
 const u2p={};for(const p of pands)if(p.id!=null)u2p[String(p.id)]=pid((p.properties||{}).identificatie);
 const pmap={};for(const p of pands){const pr=p.properties||{};if(bad.test(pr.status||'')||!p.geometry)continue;pmap[pid(pr.identificatie)]={pr,geo:p.geometry}}
 const byP={};let nV=0;
 // een woning van 99.999 of 999.999 m² is een invulwaarde in de BAG: reken met 120 m²
 for(const v of vbos){const pr=v.properties||{};if(bad.test(pr.status||'')||!v.geometry)continue;const c=v.geometry.coordinates;if(!inPolys(c,polys))continue;
  const ph=pr['pand.href'],ps=Array.isArray(pr.pand)?pr.pand:pr.pand?[pr.pand]:ph?(Array.isArray(ph)?ph:[ph]).map(h=>u2p[String(h).split('/').pop()]||String(h)):[];const id=ps.length?pid(ps[0]):'v'+nV;nV++;
  (byP[id]=byP[id]||{w:0,wm2:0,u:{},str:{},pt:c}).pt=byP[id].pt;const B=byP[id];
  const gd=String(pr.gebruiksdoel||'').split(/[,;]/)[0].trim(),m2=+pr.oppervlakte||0;
  if(gd==='woonfunctie'){B.w++;B.wm2+=m2>=99999?120:m2}else{const g=UTIL[gd]?gd:OVERIG,km2=utilM2(g,m2);B.u[g]=(B.u[g]||0)+m2;B.e=B.e||{};B.e[g]=(B.e[g]||0)+m2*km2;B.gr=Math.max(B.gr||0,basisPiek({type:UTIL[g][0],func:UTIL[g][1],m2,km2}))}
  const st=pr.openbare_ruimte_naam;if(st)B.str[st]=(B.str[st]||0)+1}
 const blocks=[],single=[],rand=P_=>P_&&P_.geo.type==='Polygon'?P_.geo.coordinates[0]:P_&&P_.geo.type==='MultiPolygon'?P_.geo.coordinates[0][0]:null,
  midden=ring=>XY([ring.reduce((s,p)=>s+p[0],0)/ring.length,ring.reduce((s,p)=>s+p[1],0)/ring.length]);
 // een groot dak zonder grote aansluiting in het pand, of zonder adres (een stal of loods): een blok met alleen panelen
 const zonDak=(id,cen,bj,street,ms)=>blocks.push({type:'fabriek',func:'industrie',nm:'Dak met zonnepanelen',bj,lab:labelFromYear(bj),real:0,x:cen[0],y:cen[1],street,pids:[id],ms:0,m2:0,pp:0,gv:1,kwh:0,ez:0,pv:+ZF[id],zf:+ZF[id],zk:zonEigen(id,ms),...tk(id)}),
  zonEigen=(id,ms)=>+ZF[id]>=ZON_EIGEN*(ms?.5:1)?1:0;
 for(const id in byP){const B=byP[id],P_=pmap[id],bj=P_?+P_.pr.bouwjaar:0,ring=rand(P_);
  const cen=ring?midden(ring):XY(B.pt);
  const street=Object.entries(B.str).sort((a,b)=>b[1]-a[1])[0];
  const lb=LB(id),lab=lb?lb.l:labelFromYear(bj),real=lb?Math.min(lb.n,Math.max(1,B.w)):0;
  const rk=reg&&B.w?+reg.w[id]||kwhWoning(B.w>=4?'app':'rij',B.wm2/B.w,bj):0,ek=zl&&+reg.e[id]||0,pv=zl&&+reg.z[id]||0; // kWh per woning van het net, eigen zonnestroom erbij, kWp op dit pand
  if(B.w>=4)blocks.push({type:'app',aantal:B.w,rk,ek,pv,m2:B.wm2/B.w,bj,lab,real,x:cen[0],y:cen[1],street:street&&street[0],pids:[id],...tk(id)});
  else if(B.w>0)single.push({id,w:B.w,...(EP?{ep:EP.has(id)?1:0}:{}),rk,ek,pv,m2:B.wm2,bj,lab,real,x:cen[0],y:cen[1],ring,street:street&&street[0],...tk(id)});
  // per functie een blok. Met register: kleine aansluitingen (gv 0) los van de grote (gv 1), want alleen die laatste kunnen klant zijn
  const ru=reg&&reg.u[id]||{},rs=reg&&reg.s&&reg.s[id]||{},ms=MSP.has(id)?1:0,n0=blocks.length;let pp=0;
  for(const gd in B.u){const[type,func,,c]=UTIL[gd];if(reg){if(ru[c])pp+=basisPiek({type,func:rs[c]==='d'?'datacenter':func,m2:1,km2:ru[c][1]})}else if(B.u[gd]>=30)pp+=basisPiek({type,func,m2:B.u[gd],km2:B.e[gd]/B.u[gd]})}
  if(!reg&&!ms)pp=Math.max(B.gr||0,pp/2);
  for(const gd in B.u){const[type,func,nm,c]=UTIL[gd],m2=B.u[gd],[kv,gv,mg,ez=0]=ru[c]||[0,0,0],
    zet=x=>{if(x.m2>=30)blocks.push({type,func,nm,bj,lab,real:lb?1:0,x:cen[0],y:cen[1],street:street&&street[0],pids:B.w>=4?[]:[id],ms,...x,...tk(id)})};
   if(!reg)zet({m2,pp,kwh:B.e[gd]});else{if(gv)zet({m2:mg,pp,gv:1,kwh:gv,so:SOORT[rs[c]],...(rs[c]==='d'?{type:'fabriek',func:'datacenter'}:{})});zet({m2:m2-mg,pp:0,gv:0,kwh:kv+ez,ez})}}
  // panelen op een pand zonder woningen: bij de kleine aansluiting, anders bij de grootste functie
  if(pv&&!B.w&&blocks.length>n0)blocks.slice(n0).sort((a,b)=>(a.gv||0)-(b.gv||0)||b.m2-a.m2)[0].pv=pv;
  // panelen op een groot dak: bij de grootste grote aansluiting in het pand
  if(+ZF[id]>0&&!B.w){const L=blocks.slice(n0).filter(b=>b.gv).sort((a,b)=>b.m2-a.m2);if(!L.length)zonDak(id,cen,bj,street&&street[0],ms);else{L[0].pv=L[0].zf=+ZF[id];if(zonEigen(id,ms))for(const b of L)b.zk=1}}}
 for(const id in ZF){const r=!byP[id]&&rand(pmap[id]);if(r&&+ZF[id]>0)zonDak(id,midden(r),+pmap[id].pr.bouwjaar||0,undefined,0)}
 const parent=single.map((_,k)=>k),find=k=>{while(parent[k]!==k){parent[k]=parent[parent[k]];k=parent[k]}return k};
 const vmap=new Map();single.forEach((s,k)=>{if(!s.ring)return;const seen=new Set();for(const[x,y]of s.ring){const key=x.toFixed(6)+','+y.toFixed(6);if(seen.has(key))continue;seen.add(key);const l=vmap.get(key);if(l)l.push(k);else vmap.set(key,[k])}});
 const pairs=new Map();for(const l of vmap.values())for(let a=0;a<l.length;a++)for(let b=a+1;b<l.length;b++){const key=l[a]<l[b]?l[a]+'|'+l[b]:l[b]+'|'+l[a];pairs.set(key,(pairs.get(key)||0)+1)}
 for(const[key,c]of pairs)if(c>=2){const[a,b]=key.split('|').map(Number);parent[find(a)]=find(b)}
 // type volgt uit de hele rij, ook als die over meer trafo's of over blokken van tien panden is verdeeld
 const rijen={};single.forEach((s,k)=>{const r=find(k);s.rij=rijen[r]=rijen[r]||{w:0,n:0};s.rij.w+=s.w;s.rij.n++});
 const cl={};single.forEach((s,k)=>{const c=find(k)+'|'+(s.msr||'')+'|'+(s.ep??'');(cl[c]=cl[c]||[]).push(s)}); // per trafo apart, en woningen met en zonder eigen plek
 for(const k in cl){let m=cl[k];const xs=m.map(s=>s.x),ys=m.map(s=>s.y);const ax=Math.max(...xs)-Math.min(...xs)>=Math.max(...ys)-Math.min(...ys)?'x':'y';m.sort((a,b)=>a[ax]-b[ax]);
  for(let c=0;c<m.length;c+=10){const ch=m.slice(c,c+10),w=ch.reduce((s,a)=>s+a.w,0),m2=ch.reduce((s,a)=>s+a.m2,0),bj=Math.round(ch.reduce((s,a)=>s+a.bj*a.w,0)/w);
   const st={},lv={};ch.forEach(a=>{if(a.street)st[a.street]=(st[a.street]||0)+a.w;lv[a.lab]=(lv[a.lab]||0)+a.w});const street=Object.entries(st).sort((a,b)=>b[1]-a[1])[0];
   const lab=Object.entries(lv).sort((a,b)=>b[1]-a[1])[0][0],real=ch.reduce((s,a)=>s+a.real,0);
   blocks.push({type:ch[0].rij.w<=2&&ch[0].rij.n<=2?'vrij':'rij',...(ch[0].ep!=null?{ep:ch[0].ep}:{}),rk:ch.reduce((s,a)=>s+a.rk*a.w,0)/w,ek:ch.reduce((s,a)=>s+a.ek*a.w,0)/w,pv:ch.reduce((s,a)=>s+a.pv,0),...(ch[0].msr?{msr:ch[0].msr,lpk:ch.every(a=>a.lpk)?1:0}:{}),pids:ch.map(a=>a.id),aantal:w,m2:m2/w,bj,lab,real,x:ch.reduce((s,a)=>s+a.x,0)/ch.length,y:ch.reduce((s,a)=>s+a.y,0)/ch.length,street:street&&street[0]})}}
 if(!blocks.length)throw new Error('geen gebouwen gevonden in deze buurt.');
 let M=[];
 if(kop){M=kop.t.map(t=>({id:t[0],loc:XY([t[1]/1e5,t[2]/1e5]),pts:[],cap:t[3],nbl:t[4],pk:t[5],name:t[6],ntr:t[7]}));if(NW.size)M.push({id:NIEUW,loc:[0,0],pts:[],cap:0,nbl:0,pk:0,name:'',ntr:0});
  // pand zonder koppeling (bijvoorbeeld een ligplaats): zelfde trafo als het dichtstbijzijnde blok
  const met=blocks.filter(b=>b.msr&&b.msr!==NIEUW);for(const b of blocks)if(!b.msr){let bd=1e18;for(const c of met){const d=(c.x-b.x)**2+(c.y-b.y)**2;if(d<bd){bd=d;b.msr=c.msr}}}}
 else if(msrs&&msrs.length){for(const r of msrs){const pts=[];let inside=inPolys([r[1]/1e5,r[2]/1e5],polys);const d=r[8];for(let k=0;k<d.length;k+=2){const ll=[(r[1]+d[k])/1e5,(r[2]+d[k+1])/1e5];if(!inside&&inPolys(ll,polys))inside=true;pts.push(XY(ll))}
   if(inside)M.push({id:r[0],loc:XY([r[1]/1e5,r[2]/1e5]),pts,cap:r[3],nbl:r[4],pk:r[5],name:r[6],ntr:r[7]})}
  // twee SlimLaden-MSR's bij hetzelfde Liander-station: één trafo, anders telt de capaciteit dubbel
  {const st=new Map(),U=[];for(const m of M){const k=m.cap>0&&m.name?[m.name,m.cap,m.pk].join('|'):null,x=k&&st.get(k);if(x){x.pts=x.pts.concat(m.pts);continue}if(k)st.set(k,m);U.push(m)}M=U}
  const H=new Map(),C=60;M.forEach(m=>{for(const p of m.pts){const k=Math.floor(p[0]/C)+','+Math.floor(p[1]/C);(H.get(k)||H.set(k,[]).get(k)).push([p[0],p[1],m])}});
  const near=(x,y)=>{let best=null,bd=1e18;for(let r=0;r<=6;r++){const cx=Math.floor(x/C),cy=Math.floor(y/C);for(let a=-r;a<=r;a++)for(let b=-r;b<=r;b++){if(Math.max(Math.abs(a),Math.abs(b))!==r)continue;for(const p of H.get((cx+a)+','+(cy+b))||[]){const dd=(p[0]-x)**2+(p[1]-y)**2;if(dd<bd){bd=dd;best=p[2]}}}if(best&&r>=1)break}
   if(!best)for(const m of M){const dd=(m.loc[0]-x)**2+(m.loc[1]-y)**2;if(dd<bd){bd=dd;best=m}}return best};
  if(M.length)for(const b of blocks){const m=near(b.x,b.y);b.msr=m?m.id:''}}
 // levert een station met de getelde daken erbij meer terug dan zijn capaciteit, dan hangen de grootste velden er niet aan: die krijgen een eigen trafo
 const eigen=b=>b.zk||b.gv&&b.pp>=(b.ms?50:100),kw=P?maxOf(P.zon)*900/8760:.75;
 for(const m of M){if(m.id===NIEUW)continue;const cap=m.cap||CAP_ONB,B=blocks.filter(b=>b.msr===m.id&&b.pv>0&&!eigen(b));let s=B.reduce((t,b)=>t+b.pv*kw,0);
  for(const b of B.filter(b=>b.zf).sort((a,b)=>b.zf-a.zf)){if(s<=cap)break;s-=b.pv*kw;for(const x of blocks)if(x===b||x.gv&&x.pids[0]===b.pids[0])x.zk=1}}
 // openbare laadpalen, per trafo één object
 const PL=new Map();if(kop&&kop.l)for(const[k,lo,la]of kop.l)(PL.get(k)||PL.set(k,[]).get(k)).push(XY([lo/1e5,la/1e5]));
 let bx0=Infinity,by0=Infinity,bx1=-Infinity,by1=-Infinity;for(const b of blocks){bx0=Math.min(bx0,b.x);bx1=Math.max(bx1,b.x);by0=Math.min(by0,b.y);by1=Math.max(by1,b.y)}
 const GEOI=opt.geo?(()=>{let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;for(const p of polys)for(const pt of p[0]){const[x,y]=XY(pt);a=Math.min(a,x);c=Math.max(c,x);b=Math.min(b,y);d=Math.max(d,y)}return{a,b,c,d}})():null;
 if(GEOI){bx0=GEOI.a;by1=GEOI.d;bx1=GEOI.c;by0=GEOI.b}
 const span=Math.max(bx1-bx0,by1-by0,50);let n=GEOI?clamp(Math.ceil(span/TILE)+2,8,opt.nmax||GMAX):clamp(Math.ceil(span/50)+1,8,24),merged;
 for(let f=1;;f++){const cell=GEOI?TILE:span/(n-1)*f,grp={};
  for(const b of blocks){const lab=b.lab,ci=Math.floor((b.x-bx0)/cell),cj=Math.floor((by1-b.y)/cell);
   const key=[b.msr||'',b.type,b.ep??'',b.func||'',b.nm||'',b.so||'',b.gv??'',b.type==='rij'||b.type==='vrij'||b.type==='app'?lab:'',b.pp>=100?2:b.ms&&b.pp>=50?1:0,b.zf||b.zk?b.pids[0]:'',ci,cj].join('|');const g=grp[key]=grp[key]||{...b,aantal:0,m2s:0,bjs:0,ws:0,xs:0,ys:0,k:0,streets:{},rl:0,nu:0,pids:[],lpk:1,pp:0,ms:0,kwh:0,rks:0,eks:0,ez:0,pv:0};g.kwh+=b.kwh||0;g.ez+=b.ez||0;g.pv+=b.pv||0;g.rks+=(b.rk||0)*(b.aantal||0);g.eks+=(b.ek||0)*(b.aantal||0);g.lpk=g.lpk&&b.lpk?1:0;g.pp=Math.max(g.pp,b.pp||0);g.ms=g.ms||b.ms||0;g.pids=g.pids.concat(b.pids||[]);g.rl+=b.real||0;g.nu+=b.aantal||1;
   const w=b.aantal||1;g.aantal+=b.aantal||0;g.m2s+=b.aantal?b.m2*b.aantal:b.m2;g.bjs+=(b.bj||0)*w;g.ws+=w;g.xs+=b.x;g.ys+=b.y;g.k++;if(b.street)g.streets[b.street]=(g.streets[b.street]||0)+w}
  merged=Object.values(grp);if(GEOI||merged.length+PL.size<=n*n*.8||f>6)break}
 const objs=[],used=new Set();let id=0;merged.sort((a,b)=>(b.aantal||b.m2s/100)-(a.aantal||a.m2s/100));
 const cell=GEOI?TILE:span/(n-1);let pvAcc=0;const cb=opt.cbs||null,pvPct=opt.pv??zonNu(cb),apaCbs=cb&&cb.autos!=null,apa=apaCbs?Math.min(cb.autos,2.5):evl?evl.apa:.95,RK=new Map();
 // zijn de openbare laadpalen bekend, dan laden de huidige e-auto's daar en verdeelt verdeelLaden alleen de extra auto's uit het scenario
 const{share,bron:evBron}=evAandeel(code,evl,cb&&cb.autos),palen=kop&&kop.l?kop.l.length:null,wens=opt.evm==='pct'?opt.evp/100:share,evEx=palen==null?wens:Math.max(0,wens-share);
 const plek=(x,y)=>{let i=clamp(Math.round((x-bx0)/cell),0,n-1),j=clamp(Math.round((by1-y)/cell),0,n-1);
  if(used.has(i+','+j)){let best=null,bd=1e9;for(let R=4;;R*=2){bd=1e9;for(let a=Math.max(0,i-R);a<=Math.min(n-1,i+R);a++)for(let c=Math.max(0,j-R);c<=Math.min(n-1,j+R);c++){if(used.has(a+','+c))continue;const d=(a-i)**2+(c-j)**2;if(d<bd){bd=d;best=[a,c]}}if(bd<=R*R||R>=n)break}if(!best)return null;[i,j]=best}
  used.add(i+','+j);return[i,j]};
 for(const g of merged){const ij=plek(g.xs/g.k,g.ys/g.k);if(!ij)continue;const[i,j]=ij,bj=Math.round(g.bjs/g.ws)||0,lab=g.lab||labelFromYear(bj),rs=Math.round(Math.min(1,g.rl/g.nu)*100),lsrc=rs?`label ${lab}: ${rs}% geregistreerd (EP-Online via RIVM), rest geschat uit bouwjaar`:`label ${lab} geschat uit bouwjaar`,st=Object.entries(g.streets).sort((a,b)=>b[1]-a[1])[0],sn=st?st[0]:'';
  const o=Object.assign({id:++id,type:g.type,i,j},TYPES[g.type].d);if(g.msr)o.msr=g.msr;if(GEOI)o.pids=[...new Set(g.pids)];
  if(TYPES[g.type].cat==='w'){o.aantal=g.aantal;o.m2=Math.round(g.m2s/g.aantal)||80;o.label=lab;o.bj=bj;o.verw=opt.wp&&bj>=2015?'wp_lucht':'gas';
   if(zl)o.pv=Math.round(g.pv*10)/10;else{pvAcc+=g.aantal*pvPct/100;const npv=Math.floor(pvAcc);pvAcc-=npv;o.pv=Math.round(npv*(g.type==='app'?1:3.5)*10)/10}
   if(reg)RK.set(o,[g.rks/g.aantal,zl?g.eks/g.aantal:eigenZon(o.type,zonNu(cb))]);
   o.name=(g.type==='app'?'Flat ':g.type==='vrij'?'Huis ':'Rij ')+(sn||'zonder straat')+(bj?` (${bj})`:'');
   if(g.ep!=null)o.ep=g.ep;o.src=`${g.aantal} woningen, gemiddeld ${o.m2} m², bouwjaar ≈ ${bj||'onbekend'}; ${lsrc}${g.ep!=null?`; ${g.ep?'er past een auto':'er past geen auto'} op eigen grond aan de straat (Kadaster en BGT)`:''}`}
  else if(g.zf&&!g.m2s){o.m2=0;o.func=g.func;o.label=lab;o.verw='gas';o.pv=g.pv;o.lp=0;o.name=g.nm+(sn?' '+sn:'');o.src=`${nf.format(g.pv)} kWp zonnepanelen op dit dak, geteld op de luchtfoto's van 2025 en 2026; bouwjaar ≈ ${bj||'onbekend'}; het verbruik achter deze aansluiting is niet bekend`}
  else{o.m2=Math.round(g.m2s);o.func=g.func;o.bj=bj;o.km2=Math.max(.1,Math.round(g.kwh/g.m2s*10)/10);o.label=lab;o.verw='gas';o.pv=Math.round(g.pv*10)/10;o.lp=0;o.name=(g.so||g.nm)+(sn?' '+sn:'')+(g.gv?', grote aansluiting':'');o.src=`${nf.format(o.m2)} m² ${g.nm.toLowerCase()} uit de BAG, bouwjaar ≈ ${bj||'onbekend'}; ${lsrc}`;
   if(reg){o.src+=g.gv?`${g.so?`; soort gebruiker: ${g.so.toLowerCase()} (Overture Maps of TOP10NL)`:''}; grote aansluiting (meer dan 3x80 A), ${nf.format(g.kwh)} kWh per jaar geschat uit oppervlakte en soort gebruik`:`; kleine aansluiting, ${nf.format(g.kwh-g.ez)} kWh per jaar volgens het Liander-register${g.ez>=1?` en ${nf.format(g.ez)} kWh per jaar eigen zonnestroom`:''}`;if(!g.gv)o.pf=0}if(g.zf)o.src+=`; ${nf.format(g.zf)} kWp zonnepanelen op het dak, geteld op de luchtfoto's van 2025 en 2026`}
  if(g.zf)o.zf=1;if(g.zk)o.zk=1;
  if(g.pp){const e=basisPiek(o);if(e>0)o.pf=Math.round(g.pp/e*1000)/1000;if(g.ms){o.ms=1;o.src+='; middenspanningskabel eindigt bij dit pand'}}
  if(g.msr===NIEUW)o.src+='; trafo nog onbekend (nieuwbouw)';else if(kop&&g.msr)o.src+=g.lpk?'; trafo volgens laadpalen op dezelfde kabel':'; trafo geschat met de kabelkaart';
  objs.push(o)}
 for(const[k,L]of PL){const m=L.reduce((s,p)=>[s[0]+p[0]/L.length,s[1]+p[1]/L.length],[0,0]),c=L.reduce((a,p)=>Math.hypot(p[0]-m[0],p[1]-m[1])<Math.hypot(a[0]-m[0],a[1]-m[1])?p:a),ij=plek(...c),t=kop.t[k];if(!ij)continue;
  objs.push(Object.assign({id:++id,type:'laadplein',i:ij[0],j:ij[1]},TYPES.laadplein.d,{gebruik:'straat',lp:2*L.length,evkwh:Math.round(PAAL_KWH*(share>0?Math.min(1,wens/share):1)),msr:t[0],
   name:`${L.length>1?L.length+' laadpalen':'Laadpaal'} bij ${t[6].split(' · ')[1]||'MSR '+t[6]}`,src:`${L.length} openbare laadpa${L.length>1?'len':'al'} met elk 2 laadpunten. Trafo en ligging komen uit de laadpuntenlijst van Liander, het verbruik is het Amsterdamse gemiddelde`,
   ...(GEOI?{palen:L.map((p,q)=>[(p[0]-bx0)/cell+.25*L.slice(0,q).filter(z=>z[0]===p[0]&&z[1]===p[1]).length,(by1-p[1])/cell].map(z=>Math.round(z*100)/100))}:{})}))} // zelfde plek: 3 m ernaast
 verdeelLaden(objs,evEx,apa);const olTot=laadVolgorde(objs);
 const start=ijkCbs(objs,cb,opt,!!reg);
 // register: kWh per woning van het net, inclusief de stroom van warmtepompen. Die rekent het model apart, dus eraf. Bewaard als factor op kwhWoning
 for(const[o,[k,z]]of RK){const w=kwhWoning(o.type,o.m2,o.bj);o.kf=Math.round(clamp(Math.max(k-warmteKwh(o)/o.aantal,.5*w)+z,100,20000)/w*1000)/1000;o.src+=`; stroom ${nf.format(k)} kWh per woning van het net volgens het Liander-register`+(z>=1?` en gemiddeld ${nf.format(z)} kWh eigen zonnestroom in deze postcode`:'')}
 const usedM=new Set(objs.map(o=>o.msr).filter(Boolean)),tr=M.filter(m=>usedM.has(m.id)).map((m,k)=>({id:m.id,name:m.id===NIEUW?'Nieuwbouw, trafo onbekend':m.name?'MSR '+m.name:'MSR '+m.id,cap:m.cap||0,nbl:m.nbl||0,pk:m.pk||0,src:m.cap?`Liander, ${m.ntr} transformator${m.ntr>1?'en':''}`:m.id===NIEUW?'BAG, bouwjaar vanaf 2025':kop?'staat op de kabelkaart van Liander, niet in de piekenlijst':'geen capaciteitsdata',
  i:clamp(Math.round((m.loc[0]-bx0)/cell),0,n-1),j:clamp(Math.round((by1-m.loc[1])/cell),0,n-1)}));
 const nw=objs.reduce((s,o)=>s+(TYPES[o.type].cat==='w'?o.aantal:0),0),grid=TRAFO[code]||null;
 const geo=GEOI?{v:1,lon0,lat0,kx,ky,x0:bx0,y1:by1,cell:TILE,sloop:[],poly:polys.map(p=>p.map(r=>r.map(([x,y])=>[+x.toFixed(6),+y.toFixed(6)])))}:undefined;
 return{v:2,n,geo,trafos:tr,trafo:tr.some(t=>t.id!==NIEUW)&&tr.every(t=>t.cap>0||t.id===NIEUW||kop)?tr.reduce((s,t)=>s+(t.cap||(t.id===NIEUW?0:CAP_ONB)),0):grid?grid[1]:Math.max(400,Math.ceil(nw/120)*400),...stuur(),buurt:{code,naam,gemeente,ol:{[code]:olTot},vbo:nV,lab:labels?Object.keys(labels).length:null,start,reg:!!reg,gv:reg&&reg.g?{...reg.g,ref:perFunctie(objs),refz:zonGroot(objs)}:undefined,zon:zl?'liander':'cbs',foto:!!(reg&&reg.f),ev:{share,bron:evBron,palen,apa,apaBron:apaCbs?'cbs':evl?'slimladen':'landelijk',msr:evl?evl.n:0,mode:opt.evm,pct:opt.evp}},grid,objs}}
window.__buurtlab={get TL(){return TL},tlAan,tlUit,tlStand,buildFromBag,importMsr:async(id,opt)=>importMsr((await msrData()).find(m=>m.id===id),opt),selectT:id=>selectT(id),importBuurt:(code,opt)=>importBuurt({code},opt),get state(){return state},get R(){return R},recompute,setState,select:id=>select(id),
 screen:(i,j,y=4)=>{const v=new THREE.Vector3(pos(i),y,pos(j)).project(camera),r=renderer.domElement.getBoundingClientRect();return[Math.round(r.left+(v.x+1)/2*r.width),Math.round(r.top+(1-v.y)/2*r.height)]}};


/* ---------- tijdlijn: de stroom per kwartier in de grafiek en in het 3D-beeld ---------- */
/* Speelt de periode uit de grafiek af. Per gebouw tellen dezelfde termen op als in recompute, dus de som per trafo is precies de nettolijn in de
   grafiek (zonder toeslag voor toeval en netverlies). De kabels komen uit kabels/<buurt>.json (tools/kabelroutes.py). Tussen twee kwartieren loopt
   de waarde in een rechte lijn. TL.k = plek in de periode, in kwartieren. */
const TL={aan:false,speelt:false,k:0,st:0,n:QD,O:[],S:[],G:[],nieuw:false,los:0},KABEL={};
const R_RECHT=100; // m: verder van een kabel is de route onbekend
const STAP={dag:4,week:16,maand:64},minder=matchMedia('(prefers-reduced-motion: reduce)'),rustig=()=>minder.matches; // STAP: kwartieren per seconde
async function haalKabels(b){const uit={};if(b&&GEO())await Promise.all((b.codes||[b.code]).map(async c=>{if(!KABEL[c])try{const r=await fetch(dataVan(c)+'kabels/'+encodeURIComponent(c)+'.json');if(r.ok)KABEL[c]=await r.json()}catch(e){}
 const j=KABEL[c];if(j&&j.v===1)for(const t in j.t)uit[t]=uit[t]||{o:j.o,r:j.t[t]}}));return uit}
// laadvermogen van een gebouw in de getoonde periode
const evDeel=(o,st,n)=>o.lp>0?laadReeks(o,R.ctx,new Float32Array(n),st,n):null;
// kabels, aansluitingen en gebouwvormen opzetten
function tlBouw(){const geo=GEO(),T=trafos().filter(t=>t.id!==NIEUW),K=TL.kab||{},heeft=Object.keys(K).length>0,G=T.map(t=>{const k=geo&&K[t.id],b=k&&BuurtStroom.lees(k.r,k.o,geo.wereld);return{id:t.id,t,x:b?b.X[0]:pos(t.i)+4.1,z:b?b.Z[0]:pos(t.j)+(geo?4.1:6),boom:b,max:geo&&heeft&&t.src!=='eigen ontwerp'?R_RECHT:0}});
 const rand=!T.length&&!geo;if(rand)G.push({id:'',x:0,z:(N*TILE)/2+1}); // eigen ontwerp zonder trafo: aansluiting aan de rand
 const ix=new Map(G.map((g,i)=>[g.id,i])),L=[];TL.O=[];TL.los=0;TL.G=G;TL.K=[];
 for(const o of state.objs){if(R.per[o.id].klant){ // eigen trafo: geen kabel in beeld, wel de getelde panelen op het dak
   const v=geo&&o.zf&&o.pv>0&&(o.pids||[]).map(p=>geo.pand(p)).find(v=>v);if(v)TL.K.push({x:v.c[0],z:v.c[1],ring:v.r,h:v.h,opp:v.a,kwp:o.pv,b:1});continue}const g=rand?0:ix.get(o.msr);if(g===undefined){TL.los++;continue}
  const k=TL.O.push(o)-1,w=TYPES[o.type].cat==='w'?o.aantal:0;
  if(geo&&o.palen){for(const[a,b]of o.palen)L.push({g,o:k,x:pos(a),z:pos(b),a:1/o.palen.length,b:0});continue}
  const V=geo?(o.pids||[]).map(p=>[p,geo.pand(p)]).filter(v=>v[1]):[],n=V.length;
  if(!n){const gr=groups[o.id],h=o.pv>0&&gr?new THREE.Box3().setFromObject(gr).max.y:0;L.push({g,o:k,x:pos(o.i),z:pos(o.j)+(geo?0:6),e:geo?null:[pos(o.i),pos(o.j)+3.6],h,a:1,b:1,w});continue}
  // welk dak in een blok panelen heeft is niet bekend: de grootste geschikte daken eerst, bij huizen eerst een gewone installatie (4 kWp per woning), dan tot het dak vol is
  const kwp=new Array(n).fill(0);if(o.pv>0){const zm=zonMax(),pot=V.map(([p])=>{const b=ZON&&ZON.p&&ZON.p[p];return b&&zm<9&&b[0]>zm?0:(geo.pvm2(p)||0)*KWP_M2*dakDeel(p,o)});let r=o.pv;
   const vol=pot.map((_,i)=>i).sort((a,b)=>pot[b]-pot[a]),maat=o.type==='rij'||o.type==='vrij'?4*o.aantal/n:1e9;
   for(const m of maat<1e9?[maat,1e9]:[maat])for(const i of vol){const d=clamp(Math.min(pot[i],m)-kwp[i],0,r);kwp[i]+=d;r-=d}if(r>.01){const s=o.pv-r;for(let i=0;i<n;i++)kwp[i]+=s>0?r*kwp[i]/s:r/n}}
  V.forEach(([pid,v],i)=>L.push({g,o:k,pid,x:v.c[0],z:v.c[1],ring:v.r,h:v.h,opp:v.a,kwp:kwp[i],a:1/n,b:o.pv>0?kwp[i]/o.pv:0,w:w/n}))}
 BuurtStroom.maak(scene,G,L,!geo);TL.L=L;tlDaken();tlFocus();
 const los=L.filter(p=>p.los).length;$('#tl-let').textContent=[geo&&!heeft&&T.length?'De kabelkaart laadde niet: rechte lijnen in plaats van kabels.':los>L.length*.03?`Van ${nf.format(los)} van de ${nf.format(L.length)} aansluitingen is de kabelroute onbekend. Die staan niet in beeld, maar tellen wel mee bij de trafo.`:'',
  TL.los?`${nf.format(TL.los)} ${TL.los>1?'blokken':'blok'} zonder bekende trafo ${TL.los>1?'staan':'staat'} niet in beeld.`:''].filter(Boolean).join(' ')}
// zonnepanelen op het dak: de omtrek van het dak, verkleind tot het oppervlak van de panelen (0,2 kWp per m²)
function tlDaken(){weg(TL.dak);TL.dak=null;const A=[];for(const p of TL.L.concat(TL.K)){if(!(p.b>0)||!p.ring)continue;const f=Math.sqrt(Math.min(.95,p.kwp/KWP_M2/Math.max(1,p.opp))),r=p.ring.slice(0,-1).map(([x,z])=>new THREE.Vector2(p.x+(x-p.x)*f,p.z+(z-p.z)*f));
  if(r.length<3)continue;for(const t of THREE.ShapeUtils.triangulateShape(r,[]))for(const i of t)A.push(r[i].x,p.h+.3,r[i].y)}
 if(!A.length)return;const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(A,3));TL.dak=new THREE.Mesh(g,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));scene.add(TL.dak)}
// alle echte gebouwen als één vorm: dan blijft het beeld ook bij duizenden gebouwen vloeiend
function tlDorp(){weg(TL.dorp);TL.dorp=null;const geo=GEO(),aan=TL.aan&&!!geo;for(const k in groups)if(groups[k].userData.vorm)groups[k].visible=!aan;if(geo)geo.wees(!aan);if(!aan)return;
 const s=stijl(),kl=c=>{const k=new THREE.Color(c);return[k.r,k.g,k.b]},foc=selT,net=kl(foc?s.keuze:s.gebouw),niet=kl(s.buiten),op=new Set();
 for(const o of state.objs)for(const p of o.pids||[])if(!R.per[o.id].klant&&(!foc||o.msr===foc))op.add(p);
 const g=geo.geomFor(geo.panden(state),p=>op.has(p)?net:niet);if(!g)return;TL.dorp=new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.95}));TL.dorp.castShadow=TL.dorp.receiveShadow=true;scene.add(TL.dorp);teken()}
const STIJL={licht:{lucht:'#e3e6f0',grond:'#b3b5bd',weg:'#9b9eab',pad:'#a8aab4',water:'#8fabbd',gebouw:'#a9abb8',buiten:'#b4b6be',keuze:'#8c84cc',kiosk:'#ffffff',heen:'#2207ad',heen0:'#8a7df0',terug:'#c65a00',terug0:'#f2a846',rust:'#b4b7c8',zon:['#5a6aa3','#d98a00','#ffb300']},
 donker:{lucht:'#0f0b22',grond:'#1b1536',weg:'#2f2759',pad:'#262048',water:'#14304f',gebouw:'#463f70',buiten:'#2a2448',keuze:'#6d62b8',kiosk:'#e9e6ff',heen:'#d9d4ff',heen0:'#6a5fd0',terug:'#ffd84a',terug0:'#a97408',rust:'#4a4376',zon:['#33448c','#c98a14','#ffdc4a']}};
const stijl=()=>STIJL[isDark()?'donker':'licht'];
function tlStijl(){if(!scene)return;const s=stijl(),geo=GEO();if(!TL.aan){applyTheme();return}
 scene.background=new THREE.Color(s.lucht);mats.geoBase.color.set(s.grond);mats.plot.color.set(s.grond);mats.asph.color.set(s.weg);if(geo)geo.grondkleur(s);
 const M=BuurtStroom.M;if(M){['heen','heen0','terug','terug0','rust'].forEach(k=>M.U[k].value.set(s[k]))}TL.nieuw=true;teken()}
function tlFocus(){const M=BuurtStroom.M;if(!M)return;const i=selT?TL.G.findIndex(g=>g.id===selT):-1;BuurtStroom.toon(i<0?null:i);TL.nieuw=true;teken(false)}
function tlReeks(){const[d,nd]=periode();TL.st=d*QD;TL.n=nd*QD;TL.k=clamp(TL.k,0,TL.n-1);TL.zmax=maxOf(P.zon);
 TL.S=TL.O.map(o=>{const v=[];let z=0;for(const[k,u,c]of termen(o))if(k==='p')z=c;else v.push([unit(u),c]);return{v,z,e:evDeel(o,TL.st,TL.n),b:R.ctx.bat.get(o.id)||null}});TL.V=new Float32Array(TL.O.length);TL.Z=new Float32Array(TL.O.length);
 const D=bron().D,W=1000;let hi=1,lo=0;for(let q=0;q<TL.n;q++){hi=Math.max(hi,D.net[TL.st+q]);lo=Math.min(lo,D.net[TL.st+q])}const y=v=>(hi-v)/(hi-lo)*100,x=q=>q/(TL.n-1)*W;let a='',b='';for(let q=0;q<TL.n;q++){const v=D.net[TL.st+q];a+=`L${x(q).toFixed(1)},${y(Math.max(0,v)).toFixed(1)}`;b+=`L${x(q).toFixed(1)},${y(Math.min(0,v)).toFixed(1)}`}
 let s=`<path d="M0,${y(0)}${a}L${W},${y(0)}Z" fill="var(--st-heen)"/>`+(lo<0?`<path d="M0,${y(0)}${b}L${W},${y(0)}Z" fill="var(--st-terug)"/>`:'');if(nd>1)for(let i=1;i<nd;i++)if(nd<=7||dow(d+i)===0)s+=`<line x1="${x(i*QD)}" x2="${x(i*QD)}" y1="0" y2="100" stroke="var(--line)" vector-effect="non-scaling-stroke"/>`;
 $('#tl-g svg').innerHTML=s;const r=$('#tl-k');r.max=TL.n-1;$('#tl-zoom').value=zicht.n;let m=0,z=0;for(let q=1;q<Q;q++){if(D.net[q]<D.net[m])m=q;if(P.zon[q]>P.zon[z])z=q}TL.terug=D.net[m]<-.5?m:z;$('#tl-zon').textContent=D.net[m]<-.5?'Piek terug':'Meeste zon';TL.nieuw=true}
// vermogen per gebouw op plek TL.k, en van daaruit door de kabels
function tlStand(){const q=Math.min(Math.floor(TL.k),TL.n-1),r=Math.min(q+1,TL.n-1),f=TL.k-q,a=TL.st+q,b=TL.st+r,g=1-f,z=P.zon[a]*g+P.zon[b]*f;
 for(let i=0;i<TL.S.length;i++){const s=TL.S[i];let v=0;for(const[u,c]of s.v)v+=c*(u[a]*g+u[b]*f);if(s.e)v+=s.e[q]*g+s.e[r]*f;if(s.b)v+=s.b[a]*g+s.b[b]*f;TL.V[i]=v;TL.Z[i]=s.z*z}
 TL.som=BuurtStroom.zet(TL.V,TL.Z);const s=stijl().zon.map(k=>new THREE.Color(k)),t=clamp(z/TL.zmax,0,1),c=t<.03?s[0].lerp(s[1],t/.03):s[1].lerp(s[2],(t-.03)/.97);if(TL.dak)TL.dak.material.color.copy(c);if(!GEO()){mats.pv.color.copy(c);mats.pv.emissive.copy(c).multiplyScalar(.5)}}
const kwT=v=>Math.abs(v)<9.95?nf1.format(Math.abs(v)):nf.format(Math.abs(v));
function tlTekst(){const q=Math.min(Math.floor(TL.k),TL.n-1),f=TL.k-q,i=TL.st+q,j=TL.st+Math.min(q+1,TL.n-1),b=bron(),D=b.D,v=D.net[i]*(1-f)+D.net[j]*f,zon=D.pv[i]*(1-f)+D.pv[j]*f,pct=TL.k/(TL.n-1)*100;
 $('#tl-tijd').textContent=when(i);$('#tl-kw').innerHTML=`<b class="${v<0?'terug':'heen'}">${kwT(v)} kW</b> ${v<0?'terug naar':'van'} ${b.t?'de trafo':'het net'}`;
 $('#tl-op').textContent=`Verbruik ${kwT(v+zon)} kW, zon ${kwT(zon)} kW`;const r=$('#tl-k');r.value=q;r.setAttribute('aria-valuetext',`${when(i)}, ${kwT(v)} kW ${v<0?'terug naar het net':'van het net'}`);$('#tl-lijn').style.left=pct+'%';
 const c=$('#f-week .cur');c.style.left=`calc(52px + (100% - 64px)*${pct/100})`;c.firstElementChild.textContent=`${kwT(v)} kW${v<0?' terug':''}`;c.classList.toggle('links',pct>70)}
// labels bij de trafo's: het vermogen van nu, en hoeveel dat is van de capaciteit
function tlLabels(){const box=$('#tl-lab'),W=view.clientWidth,H=view.clientHeight,v=new THREE.Vector3(),M=BuurtStroom.M;if(!M)return;const vol=['.tl-leg','#tl-knop'].map(q=>{const e=$(q),r=e.getBoundingClientRect(),s=view.getBoundingClientRect();return[r.left-s.left+r.width/2,r.top-s.top+r.height,r.width,r.height+22]});
 while(box.children.length<TL.G.length)box.appendChild(document.createElement('span'));while(box.children.length>TL.G.length)box.lastChild.remove();const onder=H-$('#tlb').offsetHeight-20;
 for(const i of TL.G.map((_,i)=>i).sort((a,b)=>(TL.G[b].id===selT)-(TL.G[a].id===selT)||Math.abs(TL.som[b])-Math.abs(TL.som[a]))){const e=box.children[i],g=TL.G[i],k=TL.som[i];v.set(g.x,g.id?10:3,g.z).project(camera);const x=(v.x+1)/2*W,y=(1-v.y)/2*H;
  const cap=g.t&&+g.t.cap||0,t=`${kwT(k)} kW${k<0?' terug':''}`,w=t.length*7.2+16,ok=M.W[i]>=0&&v.z<1&&x>w/2&&x<W-w/2&&y>30&&y<onder&&!vol.some(b=>Math.abs(b[0]-x)<(b[2]+w)/2+3&&y>b[1]-b[3]-3&&y<b[1]+25);
  e.hidden=!ok;if(!ok)continue;vol.push([x,y,w,22]);if(e.dataset.t!==t){e.dataset.t=t;e.innerHTML=`${t}${cap?`<i style="--l:${Math.min(1,Math.abs(k)/cap)}"></i>`:''}`;e.className=(k<0?'terug':'heen')+(cap&&Math.abs(k)>cap?' vol':'')}e.style.opacity=selT&&g.id!==selT?.45:1;e.style.transform=`translate(${Math.round(x-w/2)}px,${Math.round(y-26)}px)`;e.style.width=w+'px'}}
// vermogen van de kabel onder de muis of vinger
function tlTip(e){const t=$('#tl-tip');if(e.buttons){t.hidden=true;return}pick(e);const h=ray.intersectObjects(plots)[0],c=h&&BuurtStroom.bij(h.point.x,h.point.z,Math.max(1.5,9*(TL.mpp||1)));t.hidden=!c;if(!c)return;
 t.innerHTML=`<b class="${c.kw<0?'terug':'heen'}">${kwT(c.kw)} kW</b> ${c.kw<0?'terug naar de trafo':'naar de gebouwen'}${c.won>=.5?`<br>${nf.format(c.won)} woning${Math.round(c.won)>1?'en':''} achter dit punt`:''}`;
 const r=view.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;t.style.left=clamp(x+14,4,r.width-t.offsetWidth-4)+'px';t.style.top=(y>70?y-t.offsetHeight-10:y+18)+'px'}
let tlT=0,tlU=0,tlR=0,stageZicht=true;
function tlFrame(t){const dt=Math.min(.1,(t-tlT)/1000);tlT=t;const M=BuurtStroom.M;if(!TL.aan||!M)return;
 if(TL.speelt){TL.k+=dt*STAP[zicht.n]*+$('#tl-tempo').value;if(TL.k>=TL.n-1)TL.k=0}
 if(TL.nieuw||TL.speelt&&t-tlU>60){tlU=t;TL.nieuw=false;tlStand();tlTekst();TL.lab=true;vuil=Math.max(vuil,1)}
 if(!stageZicht)return;const d=camera.position.distanceTo(controls.target),mpp=2*Math.tan(camera.fov*Math.PI/360)*d/view.clientHeight,U=M.U,z=clamp(Math.pow(1.4/mpp,.4),.7,2.1);
 U.res.value.set(view.clientWidth,view.clientHeight);U.near.value=camera.near;U.per.value=2**Math.round(Math.log2(26*mpp));U.dik.value=.62*z;U.wmin.value=clamp(1.1*z,1,2.2);U.wmax.value=12*z;if(!rustig())U.fase.value=(U.fase.value+dt*.9)%1;
 if(mpp!==TL.mpp)for(const e of document.querySelectorAll('.tl-dik i'))e.style.height=clamp(U.dik.value*Math.sqrt(+e.dataset.kw),U.wmin.value,U.wmax.value)+'px';
 if(TL.lab||mpp!==TL.mpp||vuil>0){TL.mpp=mpp;TL.lab=false;tlLabels()}
 if(!rustig()&&t-tlR>30){tlR=t;vuil=Math.max(vuil,1)}}
/* ---------- tijdlijn aan en uit ---------- */
async function tlAan(){if(TL.aan||!R||!scene||TL.bezig)return;if(GEO()&&!BuurtGeo.klaar()){TL.wil=true;return}TL.wil=false;TL.bezig=true;const b=state.buurt;try{TL.kab=await haalKabels(b)}finally{TL.bezig=false}if(state.buurt!==b)return;
 TL.aan=true;if(tool||moving)setTool(null);document.body.classList.add('stroomt');for(const e of['#g-tl','#tl-knop'])$(e).setAttribute('aria-pressed',true);$('#f-week .cur').hidden=false;tlNieuw();if(klAan)drawWeek();tlKijk();
 TL.k=clamp((zicht.d??Math.floor(bron().pki/QD))*QD-TL.st+(zicht.n==='dag'?0:24),0,TL.n-1);tlSpeel(!rustig());teken()}
// staat de camera nog op het beginstandpunt, dan zoomt hij in op de kabels, met het net vrij boven de tijdlijn
function tlKijk(){const f=N/8,c=[72*f,78*f,96*f],M=BuurtStroom.M;if(!M||!M.N||Math.hypot(...camera.position.toArray().map((v,i)=>v-c[i]))>f)return;camera.aspect=view.clientWidth/view.clientHeight;camera.updateProjectionMatrix();
 let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;for(let i=0;i<M.N;i++){x0=Math.min(x0,M.nx[i]);x1=Math.max(x1,M.nx[i]);z0=Math.min(z0,M.nz[i]);z1=Math.max(z1,M.nz[i])}
 const H=view.clientHeight,on=1-2*(H-$('#tlb').offsetHeight-26)/H,bo=1-2*70/H,d=new THREE.Vector3(.42,.78,.62).normalize(),t=new THREE.Vector3((x0+x1)/2,0,(z0+z1)/2),v=new THREE.Vector3();
 const e=new THREE.Vector3(d.z,0,-d.x).normalize(),u=new THREE.Vector3(-d.x,0,-d.z).normalize();let r=controls.maxDistance*1.5;
 for(let k=0;k<16;k++){camera.position.copy(t).addScaledVector(d,r);camera.lookAt(t);camera.updateMatrixWorld();let a=1e9,b=-1e9,l=1e9,m=-1e9;for(let i=0;i<M.N;i++){v.set(M.nx[i],0,M.nz[i]).project(camera);a=Math.min(a,v.y);b=Math.max(b,v.y);l=Math.min(l,v.x);m=Math.max(m,v.x)}
  const s=r*Math.tan(camera.fov*Math.PI/360);t.addScaledVector(e,(l+m)/2*s*camera.aspect).addScaledVector(u,((a+b)-(on+bo))/2*s/d.y);r=clamp(r*Math.max((m-l)/1.84,(b-a)/(bo-on)),controls.minDistance*2,controls.maxDistance)}
 camera.position.copy(t).addScaledVector(d,r);controls.target.copy(t);controls.update()}
function tlUit(){if(!TL.aan)return;TL.aan=false;tlSpeel(false);document.body.classList.remove('stroomt');for(const e of['#g-tl','#tl-knop'])$(e).setAttribute('aria-pressed',false);$('#f-week .cur').hidden=true;$('#tl-lab').textContent='';$('#tl-tip').hidden=true;
 BuurtStroom.weg();weg(TL.dak);TL.dak=null;tlDorp();mats.pv.color.set('#1c2a4d');mats.pv.emissive.set('#000');tlStijl();buildKiosks();tint();if(klAan)drawWeek();teken()}
function tlNieuw(){TL.sel=selT;tlBouw();tlDorp();tlKiosk();tlStijl();tlReeks()}
function tlKiosk(){if(kioskG)for(const k of kioskG.children){const g=TL.G.find(g=>g.id===k.userData.trafo);if(!g)continue;k.position.set(g.x,0,g.z);k.userData.mat.color.set(!selT||selT===g.id?stijl().kiosk:stijl().rust)}}
// na een andere selectie: alleen die trafo in kleur
function tlKies(){tlKiosk();if(TL.sel===selT)return;TL.sel=selT;tlDorp();tlFocus()}
function tlSpeel(v){TL.speelt=v;const b=$('#tl-speel');b.textContent=v?'❚❚':'▶';b.setAttribute('aria-label',v?'Pauze':'Afspelen')}
const tlNaar=q=>{TL.k=clamp(q-TL.st,0,TL.n-1);TL.nieuw=true},tlKlik=(e,box,l,r)=>{const b=box.getBoundingClientRect();TL.k=clamp((e.clientX-b.left-l)/(b.width-l-r),0,1)*(TL.n-1);TL.nieuw=true};
for(const e of['#g-tl','#tl-knop'])$(e).onclick=()=>{if(TL.aan)tlUit();else tlAan().then(()=>{if(TL.aan&&e==='#g-tl')$('.stage').scrollIntoView({behavior:rustig()?'auto':'smooth',block:'center'})})};
$('#tl-uit').innerHTML=$('#tl-uit2').innerHTML;$('#tl-x').onclick=tlUit;$('#tl-speel').onclick=()=>tlSpeel(!TL.speelt);$('#tl-prev').onclick=()=>blader(-1);$('#tl-next').onclick=()=>blader(1);
$('#tl-zoom').onchange=e=>{const q=TL.st+Math.floor(TL.k);zicht.d=Math.floor(q/QD);zicht.n=e.target.value;drawWeek();tlNaar(q)};
$('#tl-piek').onclick=()=>{zicht.d=null;drawWeek();tlSpeel(false);tlNaar(bron().pki)};
$('#tl-zon').onclick=()=>{const q=TL.terug;zicht.d=Math.floor(q/QD);drawWeek();tlSpeel(false);tlNaar(q)};
$('#tl-k').oninput=e=>{tlSpeel(false);TL.k=+e.target.value;TL.nieuw=true};
// slepen door de tijd: in de tijdlijn en in de grafiek
for(const[id,l,r]of[['#tl-g',0,0],['#f-week',52,12]]){const box=$(id);let was=null;box.addEventListener('pointerdown',e=>{if(!TL.aan||e.button)return;was=TL.speelt;tlSpeel(false);box.setPointerCapture(e.pointerId);tlKlik(e,box,l,r)});
 box.addEventListener('pointermove',e=>{if(was!==null)tlKlik(e,box,l,r)});for(const t of['pointerup','pointercancel'])box.addEventListener(t,()=>{if(was!==null){tlSpeel(was);was=null}})}
if(window.IntersectionObserver)new IntersectionObserver(L=>{stageZicht=L[L.length-1].isIntersecting}).observe($('.stage'));

/* ---------- tabs en kaart ---------- */
function showTab(t){const lab=t==='lab';$('#tab-kies').hidden=lab;$('#tab-lab').hidden=!lab;$('#t-kies').setAttribute('aria-selected',!lab);$('#t-lab').setAttribute('aria-selected',lab);
 try{history.replaceState(null,'',lab?'#ontwerpen':'#kiezen')}catch(e){}if(!lab)initMap();else setTimeout(()=>{drawWeek();drawLdc()},0)}
$('#t-kies').onclick=()=>showTab('kies');$('#t-lab').onclick=()=>showTab('lab');
document.querySelector('.tabs').addEventListener('keydown',e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){const lab=$('#t-kies').getAttribute('aria-selected')==='true';showTab(lab?'lab':'kies');$(lab?'#t-lab':'#t-kies').focus()}});
$('#start-leeg').onclick=()=>{setState({v:2,n:10,trafo:400,...stuur(),objs:[]});showTab('lab')};
$('#start-vb').onclick=()=>{setState(SAMPLE());showTab('lab')};$('#start-door').onclick=()=>showTab('lab');
$('#imp-evm').onchange=e=>{$('#imp-evp-w').hidden=e.target.value!=='pct'};
/* De kaart en het zoeken beslaan het verzorgingsgebied van Liander (profielen/liander.json, tools/liander_gebied.py). Gemeenten in gebieden.json (buurtlab-data) zijn doorgerekend: pakketten, trafo's en verbruik staan klaar.
   Elders bouwt importBuurt de buurt live op. De gemeentekeuze is alleen een sprong op de kaart. */
let GEBIED={naam:'Amsterdam',gm:'0363',box:[[52.278,4.7287],[52.4311,5.1077]]},GEBIEDEN=[];const GKEY='buurtlab-gemeente';
let LI=null,LIg=null,LIb=null;const inLi=c=>!LI||LIg.has(c.slice(2,6))||LIb.has(c); // zonder bestand geen grens
async function laadGebieden(){try{const r=await fetch('profielen/liander.json');if(r.ok){const j=await r.json();LIg=new Set(j.gm);LIb=new Set(j.bu);LI=j}}catch(e){}
 try{GEBIEDEN=(await(await fetch(DATA+'gebieden.json')).json()).map(([gm,naam,b])=>gm==='GM0363'?GEBIED:{naam,gm:gm.slice(2),box:[[b[0],b[1]],[b[2],b[3]]]})}catch(e){GEBIEDEN=[GEBIED]}
 let v=null;try{v=localStorage.getItem(GKEY)}catch(e){}const g=GEBIEDEN.find(x=>x.gm===v);if(g)GEBIED=g;const S=$('#imp-gm');S.innerHTML='<option value="" hidden>Elders in het Liander-gebied</option>'+GEBIEDEN.map(x=>`<option value="${x.gm}">${esc(x.naam)}</option>`).join('');S.value=GEBIED.gm;$('#imp-gm-w').hidden=GEBIEDEN.length<2}
function zetGebied(g){GEBIED=g;try{localStorage.setItem(GKEY,g.gm)}catch(e){}}
$('#imp-gm').onchange=e=>{const g=GEBIEDEN.find(x=>x.gm===e.target.value);if(!g)return;zetGebied(g);if(map){map.fitBounds(g.box,{animate:false});loadGebied()}};
let map=null,bLayer=null,mLayer=null,selLayer=null,RND=null,PAKKET=null; // PAKKET = buurtcodes met een kant-en-klaar pakket
const BZOOM=12,GZOOM=11; // vanaf BZOOM laden buurten en MSR's mee met het beeld; vanaf GZOOM volgt de gemeentekeuze de kaart
const TEKST={buurt:['Kies een buurt','Buurt: naam of buurtcode (bijv. BU0363AF02)','Zoek een buurt','Nog geen buurt gekozen.'],msr:['Kies een MSR','MSR: straat of stationsnummer (bijv. 3 009 655)','Zoek een MSR','Nog geen MSR gekozen.']};
async function setNiveau(n){niveau=n;pick_=null;$('#imp-go').disabled=true;const t=TEKST[n];$('#kies-kop').textContent=t[0];$('#imp-q-l').textContent=t[1];$('#imp-q').placeholder=t[2];$('#imp-q').value='';$('#imp-sug').innerHTML='';$('#bcard').innerHTML=`<p class="note">${t[3]}</p>`;$('#uitleg-buurt').hidden=n!=='buurt';$('#uitleg-msr').hidden=n!=='msr';$('#imp-geo-w').hidden=n==='msr';ist('');
 for(const b of document.querySelectorAll('[data-niveau]'))b.setAttribute('aria-pressed',b.dataset.niveau===n);if(!map)return;if(selLayer){map.removeLayer(selLayer);selLayer=null}
 map.removeLayer(n==='buurt'?mLayer:bLayer);(n==='buurt'?bLayer:mLayer).addTo(map);if(n==='msr')mGem(GEBIED.gm);laadBeeld()}
const kaartTekst=t=>{$('#map-hint').textContent=t};
let bezig=0;
function beeldTekst(){if(!map||bezig)return;const v=map.getBounds();let k=0;(niveau==='buurt'?bLayer:mLayer).eachLayer(l=>{if(v.intersects(l.getBounds()))k++});
 if(niveau==='buurt')kaartTekst(k?`${nf.format(k)} buurten in beeld. Klik op een buurt. Blauw omlijnd: met trafodata van Liander.`:map.getZoom()<BZOOM?'Zoom in om de buurten te zien.':'Hier zijn geen buurten in het Liander-gebied.');
 else{const N_=GEBIEDEN.map(g=>g.naam);kaartTekst(k?`${nf.format(k)} MSR's in beeld. Klik op een gebied. Blauw omlijnd: met trafodata van Liander.`:map.getZoom()<BZOOM?'Zoom in om de MSR-gebieden te zien.':`Hier zijn nog geen MSR-gebieden. Wel in ${N_.length>6?N_.length+' gemeenten, zie de keuzelijst':N_.join(', ')}.`)}}
const mKlaar=new Set();
async function mGem(gm){if(mKlaar.has(gm))return;mKlaar.add(gm);bezig++;if(niveau==='msr')kaartTekst('MSR-gebieden laden…');let fout=null;
 try{const L_=await msrGem(gm);mLayer.addData({type:'FeatureCollection',features:L_.map(m=>({type:'Feature',properties:{m},geometry:{type:'MultiPolygon',coordinates:m.polys}}))});dunner()}catch(e){mKlaar.delete(gm);fout=e}
 bezig--;if(niveau==='msr'){if(fout)kaartTekst('MSR-gebieden laden lukt niet ('+fout.message+').');else beeldTekst()}}
for(const b of document.querySelectorAll('[data-niveau]'))b.onclick=()=>{if(b.dataset.niveau!==niveau)setNiveau(b.dataset.niveau)};
const dunner=()=>{if(niveau==='msr'&&mLayer)mLayer.setStyle({weight:map.getZoom()<14?.6:1.5})}; // van ver weg dunne lijnen
// buurtgrenzen bij CBS, op gemeente of op kaartbeeld
const BC=new Set();
async function haalBuurten(filter,klaar){bezig++;if(niveau==='buurt')kaartTekst('Buurtgrenzen laden…');let fout=null;
 try{let u=`${CBS(2025)}?f=json&limit=1000&${filter}`;for(let p=0;u&&p<4;p++){const j=await getJSON(u);bLayer.addData((j.features||[]).filter(f=>{const c=f.properties.buurtcode;return inLi(c)&&!BC.has(c)&&BC.add(c)}));u=((j.links||[]).find(l=>l.rel==='next')||{}).href}if(klaar)klaar()}catch(e){fout=e}
 bezig--;if(niveau!=='buurt')return;if(fout){$('#map-hint').innerHTML=`Buurtgrenzen laden lukt niet (${esc(fout.message)}). <button type="button" class="btn">Opnieuw</button>`;$('#map-hint button').onclick=()=>{loadGebied();laadBeeld()}}else beeldTekst()}
let beeldT=null,GEHAALD=[];
function laadBeeld(){if(!map)return;const z=map.getZoom(),v=map.getBounds(),c=map.getCenter();
 if(z>=GZOOM){const in_=g=>L.latLngBounds(g.box).contains(c),g=in_(GEBIED)?GEBIED:GEBIEDEN.find(in_);if(g&&g!==GEBIED)zetGebied(g);$('#imp-gm').value=g?g.gm:''}
 if(niveau==='msr'){if(z>=BZOOM)for(const g of GEBIEDEN)if(v.intersects(g.box))mGem(g.gm)}
 else if(z>=BZOOM&&!GEHAALD.some(b=>b.contains(v))){const b=v.pad(.3);haalBuurten('bbox='+b.toBBoxString(),()=>GEHAALD.push(b));return}
 beeldTekst()}
async function kiesMsr(m,zoom){pick_=m;$('#imp-go').disabled=false;const row=(k,v)=>`<dt>${k}</dt><dd>${v}</dd>`;
 if(map){if(selLayer)map.removeLayer(selLayer);selLayer=L.geoJSON({type:'Feature',properties:{},geometry:{type:'MultiPolygon',coordinates:m.polys}},{style:{color:'#f35279',weight:4,fillOpacity:.15,fillColor:'#f35279'},interactive:false}).addTo(map);if(zoom)map.fitBounds(selLayer.getBounds(),{maxZoom:17,padding:[60,60]})}
 $('#bcard').innerHTML=`<h3>MSR ${esc(m.naam)}</h3><p class="note">${m.codes.length>1?m.codes.length+' buurten':'1 buurt'} · ${esc(m.codes.join(', '))}</p><dl>`+row('Woningen',nf.format(m.won))+(m.cap?row('Capaciteit',nf.format(m.cap)+' kW')+row('NBL-limiet',nf.format(m.nbl)+' kW')+row('Piek volgens Liander',nf.format(m.pk)+' kW')+row('Belasting volgens Liander',nf.format(m.pk/m.cap*100)+'%'):'')+'</dl>'+(m.cap?'':'<p class="note" style="margin:8px 0 0">Dit station staat niet in de lijst van Liander. Capaciteit en piek zijn onbekend.</p>');}
function initMap(){
 if(map||!window.L){if(!window.L)$('#map-hint').textContent='De kaart kon niet laden. Zoeken op naam of buurtcode werkt wel.';else map.invalidateSize();return}
 map=L.map('map',{zoomSnap:.5,minZoom:7,maxBounds:L.latLngBounds(LI?LI.box:[[50.7,3.3],[53.6,7.3]]).pad(.1),maxBoundsViscosity:1});RND=L.canvas({padding:.3});
 if(LI)L.polygon([[[49,0],[49,11],[56,11],[56,0]],...LI.rand.flat()],{color:'#25167a',weight:1.5,opacity:.6,fillColor:'#fff',fillOpacity:.7,interactive:false}).addTo(map); // buiten het gebied vaag
 L.tileLayer('https://service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/grijs/EPSG:3857/{z}/{x}/{y}.png',{maxZoom:19,minZoom:6,attribution:'Kaart: <a href="https://www.pdok.nl">Kadaster / PDOK</a> · Buurten: CBS'}).addTo(map);
 bLayer=L.geoJSON(null,{style:f=>({renderer:RND,color:TRAFO[f.properties.buurtcode]?'#1f5eff':'#596372',weight:TRAFO[f.properties.buurtcode]?2:1.2,fillColor:'#f35279',fillOpacity:.04}),
  onEachFeature:(f,l)=>{l.on('click',()=>{const p=f.properties;choose({code:p.buurtcode,naam:p.buurtnaam,gemeente:p.gemeentenaam,props:p},false,f)});
   l.on('mouseover',()=>l.setStyle({fillOpacity:.18}));l.on('mouseout',()=>l.setStyle({fillOpacity:.04}));l.bindTooltip(()=>esc(f.properties.buurtnaam),{sticky:true})}}).addTo(map);
 mLayer=L.geoJSON(null,{style:f=>({renderer:RND,color:f.properties.m.cap?'#1f5eff':'#596372',weight:map.getZoom()<14?.6:1.5,fillColor:'#f35279',fillOpacity:.04}),
  onEachFeature:(f,l)=>{l.on('click',()=>kiesMsr(f.properties.m));l.on('mouseover',()=>l.setStyle({fillOpacity:.25}));l.on('mouseout',()=>l.setStyle({fillOpacity:.04}));l.bindTooltip(()=>'MSR '+esc(f.properties.m.naam),{sticky:true})}});
 for(const c of new Set([DATA,...Object.keys(LI&&LI.rep||{}).map(g=>dataVan('GM'+g))]))fetch(c+'pakketten/index.json').then(r=>r.ok?r.json():null).then(j=>{if(j)PAKKET=new Set([...PAKKET||[],...Object.keys(j)])}).catch(()=>{});
 const uit=()=>{if(LI)map.setMinZoom(Math.max(6,map.getBoundsZoom(LI.box)))};uit();map.on('resize',uit); // niet verder uitzoomen dan het hele gebied
 map.fitBounds(GEBIED.box,{animate:false});map.on('zoomend',dunner);map.on('moveend',()=>{clearTimeout(beeldT);beeldT=setTimeout(laadBeeld,250)});if(niveau==='msr')setNiveau(niveau);loadGebied();setTimeout(()=>map.invalidateSize(),50)}
function loadGebied(){return niveau==='msr'?mGem(GEBIED.gm):haalBuurten('gemeentecode=GM'+GEBIED.gm)}
async function choose(pk,zoom,feat){
 pick_=pk;$('#imp-go').disabled=false;
 if(!feat){try{const j=await getJSON(`${CBS(2025)}?f=json&buurtcode=${encodeURIComponent(pk.code)}`);feat=j.features&&j.features[0];if(feat){pk.props=feat.properties;pk.naam=feat.properties.buurtnaam||pk.naam;pk.gemeente=feat.properties.gemeentenaam||pk.gemeente}}catch(e){}}
 if(map&&feat){if(selLayer)map.removeLayer(selLayer);selLayer=L.geoJSON(feat,{style:{color:'#f35279',weight:4,fillOpacity:.15,fillColor:'#f35279'},interactive:false}).addTo(map);if(zoom)map.fitBounds(selLayer.getBounds(),{maxZoom:16,padding:[30,30]})}
 const cb=await cbsBuurt(pk.code);if(pick_!==pk)return;
 const p=pk.props||{},g=TRAFO[pk.code],row=(k,v)=>v==null||v===''?'':`<dt>${k}</dt><dd>${v}</dd>`;
 $('#bcard').innerHTML=`<h3>${esc(pk.naam)}</h3><p class="note">${esc(pk.gemeente)} · ${esc(pk.code)}</p><dl>`+
  row('Inwoners',p.aantal_inwoners!=null&&p.aantal_inwoners>=0?nf.format(p.aantal_inwoners):null)+row('Huishoudens',p.aantal_huishoudens!=null&&p.aantal_huishoudens>=0?nf.format(p.aantal_huishoudens):null)+
  (cb?row('Elektriciteit per woning (CBS 2025)',cb.kwh?nf.format(cb.kwh)+' kWh':null)+row('Aardgaswoningen',cb.gas!=null?cb.gas+'%':null)+row('Stadsverwarming',cb.net!=null?cb.net+'%':null)+row("Auto's per woning",cb.autos!=null?nf1.format(cb.autos):null):'')+
  row('Oppervlakte land',p.oppervlakte_land_in_ha!=null?nf.format(p.oppervlakte_land_in_ha)+' ha':null)+
  (g?row("Trafo's (Liander)",g[0])+row('Capaciteit',nf.format(g[1])+' kW')+row('NBL-limiet',nf.format(g[2])+' kW')+row('Som van de pieken',nf.format(g[3])+' kW'):'')+
  `</dl>${GEBIEDEN.length&&!GEBIEDEN.some(x=>x.gm===pk.code.slice(2,6))?'<p class="note" style="margin:8px 0 0"><b>Nog niet doorgerekend.</b> '+(PAKKET&&!PAKKET.has(pk.code)?'Energie Buurtlab haalt de gebouwen live op; dat duurt langer. ':'')+'Verbruik en trafo\'s zijn hier een grovere schatting.</p>':g?'':'<p class="note" style="margin:8px 0 0">Geen trafodata voor deze buurt; de netcapaciteit wordt geschat.</p>'}`;
 if(feat&&feat.geometry){await Promise.all([evData(),haalOl(pk.code)]);const gm=feat.geometry,e=evAandeel(pk.code,evLocal(gm.type==='Polygon'?[gm.coordinates]:gm.coordinates),cb&&cb.autos);if(pick_===pk)$('#bcard dl').insertAdjacentHTML('beforeend',row(`Elektrische auto's (${EV_BRON[e.bron]})`,nf1.format(e.share*100)+'%'))}}

/* ---------- start ---------- */
syncControls();setHint();renderName();renderEditor();
const hadState=!!(()=>{try{return localStorage.getItem(KEY)}catch(e){return null}})();$('#start-door').hidden=!hadState;
try{initThree()}catch(err){view.innerHTML='<p class="hint" style="position:static;margin:20px">De 3D-weergave kon niet laden in deze browser. Het rekenwerk werkt wel.</p>';for(const e of['#g-tl','#tl-knop'])$(e).hidden=true}
rebuildAll();
if(state.geo&&window.BuurtGeo){const st=t=>{const l=$('#geo-load');if(l)l.textContent=t};$('#view').insertAdjacentHTML('beforeend','<p class="hint" id="geo-load" style="top:12px;bottom:auto">Kaartlagen laden…</p>');
 laadGeo(state,st).then(()=>{BuurtGeo.setN(N);buildGround();rebuildAll();if(TL.aan)tlNieuw();else if(TL.wil)tlAan();const l=$('#geo-load');if(l)l.remove()}).catch(e=>st('Kaartlagen laden lukt niet: '+e.message))}
laadGebieden().then(()=>showTab(location.hash==='#ontwerpen'?'lab':'kies'));
loadData().then(()=>{$('#loading').remove();recompute()}).catch(err=>{$('#loading').textContent='De profielen konden niet worden geladen ('+err.message+'). Open Energie Buurtlab via een webserver, bijvoorbeeld rickwol.github.io/buurtlab.'});
}
