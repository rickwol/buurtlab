/* Energie Buurtlab geo-laag: echte gebouwvormen (3DBAG), wegen/water/groen (BGT) en bouwvlakken (bestemmingsplannen, PDOK).
   Alles in het lokale meterstelsel van de import (XY t.o.v. lon0/lat0), op een raster van 12 m. */
window.BuurtGeo=(()=>{
const BAG3D='https://api.3dbag.nl/collections/pand/items',BGT='https://api.pdok.nl/kadaster/bgt/ogc/v1/collections/',
 PLU='https://service.pdok.nl/kadaster/plu/wms/v1_0',TILE=12;
const BGTC={wegdeel:'weg',ondersteunendwegdeel:'weg',waterdeel:'water',ondersteunendwaterdeel:'water'} // groen en erven alleen voor de grondkleur: niet ophalen (scheelt ~6 MB per buurt);
const COL={weg:'#7f8792',pad:'#c4bfb5',water:'#79aed3',groen:'#9cc67a',erf:'#d6d0c2'};
const BLOCK={weg:1,pad:1,water:1}; // hier kan nooit gebouwd worden

/* ---------- RD <-> WGS84 (benaderingsformules, ~0,3 m nauwkeurig) ---------- */
function rd2wgs(x,y){const X=(x-155000)*1e-5,Y=(y-463000)*1e-5,X2=X*X,Y2=Y*Y;
 const n=3235.65389*Y-32.58297*X2-.2475*Y2-.84978*X2*Y-.0655*Y2*Y-.01709*X2*Y2-.00738*X+.0053*X2*X2-.00039*X2*Y2*Y+.00033*X2*X2*Y-.00012*X*Y;
 const e=5260.52916*X+105.94684*X*Y+2.45656*X*Y2-.81885*X2*X+.05594*X*Y2*Y-.05607*X2*X*Y+.01199*Y-.00256*X2*X*Y2+.00128*X*Y2*Y2+.00022*Y2-.00022*X2+.00026*X2*X2*X;
 return[5.38720621+e/3600,52.1551744+n/3600]}
function wgs2rd(lon,lat){let x=155000+(lon-5.38720621)*68800,y=463000+(lat-52.1551744)*111260;
 for(let k=0;k<6;k++){const[l2,b2]=rd2wgs(x,y);x+=(lon-l2)*68800;y+=(lat-b2)*111260}return[x,y]}

/* ---------- toestand ---------- */
let G=null,ST=null,status=()=>{},ready=false,err='';
const P={}; // pid -> {tri:Float32Array (x,y,z,shade per vertex), foot:[[x,y]...][], h, bj}
const weg=g=>{if(!g)return;if(g.parent)g.parent.remove(g);g.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.isInstancedMesh)o.dispose();if(o.material)o.material.dispose()})}; // GPU-geheugen vrijgeven
let ground=null,orphanG=null,overlay=null,base=null,plan=null,planOK=false,bgtOK=false,bag3dOK=false;
const sx=x=>x-G.x0-(ST.N-1)/2*TILE,sz=y=>(G.y1-y)-(ST.N-1)/2*TILE;
const XY=(lon,lat)=>[(lon-G.lon0)*G.kx,(lat-G.lat0)*G.ky];
const LL=(x,y)=>[G.lon0+x/G.kx,G.lat0+y/G.ky];
const cellXY=(i,j)=>[G.x0+i*TILE,G.y1-j*TILE];
const inRing=(pt,r)=>{let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const xi=r[i][0],yi=r[i][1],xj=r[j][0],yj=r[j][1];if((yi>pt[1])!==(yj>pt[1])&&pt[0]<(xj-xi)*(pt[1]-yi)/(yj-yi)+xi)c=!c}return c};
const inPoly=(pt,p)=>inRing(pt,p[0])&&!p.slice(1).some(h=>inRing(pt,h));
async function getJSON(u,tries=3){for(let k=1;;k++){let r;try{r=await fetch(u,{headers:{Accept:'application/geo+json, application/json'}})}catch(e){if(k>=tries)throw e;await new Promise(f=>setTimeout(f,1500*k));continue}
 if(r.ok)return r.json();if(k>=tries||r.status<500&&r.status!==429)throw new Error('HTTP '+r.status+' van '+new URL(u).host);await new Promise(f=>setTimeout(f,1500*k))}} // opnieuw proberen bij 5xx/429
async function pages(u,lab,max=80,each){let out=[],n=0,p=0;while(u&&p<max){let j=await getJSON(u);const fs=j.features||[];n+=fs.length;if(each)each(fs,j);else out=out.concat(fs);status(`${lab}: ${n} opgehaald…`);const nx=(j.links||[]).find(l=>l.rel==='next');u=nx?nx.href:null;p++}return out}

/* ---------- 3DBAG ---------- */
function affineRD(){ // RD -> lokaal XY, gefit op drie punten rond het gebied
 const c=wgs2rd(...LL(G.cx,G.cy)),pts=[[c[0],c[1]],[c[0]+500,c[1]],[c[0],c[1]+500]].map(([x,y])=>[x,y,...XY(...rd2wgs(x,y))]);
 const[a,b,c2]=pts,ax=(b[2]-a[2])/500,ay=(c2[2]-a[2])/500,bx=(b[3]-a[3])/500,by=(c2[3]-a[3])/500;
 return(x,y)=>[a[2]+ax*(x-a[0])+ay*(y-a[1]),a[3]+bx*(x-a[0])+by*(y-a[1])]}
function triRing(rings,proj){ // vlak (met gaten) trianguleren in zijn eigen vlak
 const ext=rings[0];let nx=0,ny=0,nz=0;for(let i=0;i<ext.length;i++){const p=ext[i],q=ext[(i+1)%ext.length];nx+=(p[1]-q[1])*(p[2]+q[2]);ny+=(p[2]-q[2])*(p[0]+q[0]);nz+=(p[0]-q[0])*(p[1]+q[1])}
 const L=Math.hypot(nx,ny,nz);if(L<1e-9)return[];nx/=L;ny/=L;nz/=L;
 let ux,uy,uz;if(Math.abs(nz)<.9){ux=-ny;uy=nx;uz=0}else{ux=0;uy=-nz;uz=ny}const ul=Math.hypot(ux,uy,uz);ux/=ul;uy/=ul;uz/=ul;
 const wx=ny*uz-nz*uy,wy=nz*ux-nx*uz,wz=nx*uy-ny*ux;
 const to2=p=>new THREE.Vector2(p[0]*ux+p[1]*uy+p[2]*uz,p[0]*wx+p[1]*wy+p[2]*wz);
 const c=ext.map(to2),holes=rings.slice(1).map(r=>r.map(to2));
 if(THREE.ShapeUtils.isClockWise(c))c.reverse();holes.forEach(h=>{if(!THREE.ShapeUtils.isClockWise(h))h.reverse()});
 const all=[...ext,...rings.slice(1).flat()],tris=THREE.ShapeUtils.triangulateShape(c,holes),out=[];
 for(const t of tris)for(const k of t)out.push(all[k]);return out}
const LOD=()=>window.BUURTLAB_LOD||'2.2';
const r1=v=>Math.round(v*10)/10;
const sArea=r=>{let a=0;for(let i=0,j=r.length-1;i<r.length;j=i++)a+=(r[j][0]-r[i][0])*(r[j][1]+r[i][1]);return a/2};
function extrude(parts){const t=[];for(const[h,rings0]of parts){
  // buitenring tegen de klok in, gaten met de klok mee: dan wijzen alle gevels naar buiten
  const rings=rings0.map((r,k)=>{const ccw=sArea(r)>0;return(k===0)===ccw?r:r.slice().reverse()});
  for(const r of rings)for(let i=0;i<r.length-1;i++){const a=r[i],b=r[i+1];t.push(a[0],a[1],0,1,b[0],b[1],0,1,b[0],b[1],h,1,a[0],a[1],0,1,b[0],b[1],h,1,a[0],a[1],h,1)}
  const tr=triRing(rings.map(r=>r.map(([x,y])=>[x,y,h])));for(let i=0;i+2<tr.length;i+=3){let[p,q,u]=[tr[i],tr[i+1],tr[i+2]];if((q[0]-p[0])*(u[1]-p[1])-(q[1]-p[1])*(u[0]-p[0])<0)[q,u]=[u,q];for(const v of[p,q,u])t.push(v[0],v[1],v[2],.8)}}
 return new Float32Array(t)}
function parse3dbag(raw,trans,A){
 for(const f of raw){const tf=trans.get(f)||{scale:[1,1,1],translate:[0,0,0]},s=tf.scale,o=tf.translate;
  const V=f.vertices.map(v=>{const x=v[0]*s[0]+o[0],y=v[1]*s[1]+o[1],z=v[2]*s[2]+o[2],[lx,ly]=A(x,y);return[lx,ly,z]});
  const b=Object.values(f.CityObjects).find(c=>c.type==='Building');if(!b)continue;const at=b.attributes||{},pid=String(at.identificatie||f.id).replace(/\D/g,'').slice(-16);
  if(/gesloopt|ingetrokken|niet gerealiseerd/i.test(at.status||''))continue;
  const g0=+at.b3_h_maaiveld||0,tri=[],foot=[];let parts=null;
  for(const c of Object.values(f.CityObjects)){if(c.type!=='BuildingPart')continue;
   if(LOD()==='1.2'){const g=(c.geometry||[]).find(x=>x.lod==='1.2');if(!g)continue;
    // LoD1.2: één hoogte per deel; footprint = laagste horizontale vlakken
    const faces=g.boundaries.flat().map(face=>face.map(r=>r.map(k=>V[k])));let zmin=1e9,zmax=-1e9;
    for(const f of faces)for(const r of f)for(const p of r){if(p[2]<zmin)zmin=p[2];if(p[2]>zmax)zmax=p[2]}
    const gr=faces.filter(f=>f[0].every(p=>Math.abs(p[2]-zmin)<.05));const h=r1(Math.max(0,zmax-Math.max(g0,zmin)));
    const rings2=gr.map(f=>f.map(r=>r.map(p=>[r1(p[0]),r1(p[1])])));
    for(const rr of rings2){foot.push(rr);(parts||(parts=[])).push([h,rr])}continue}
   const g=(c.geometry||[]).find(x=>x.lod==='2.2')||(c.geometry||[]).find(x=>x.lod==='1.2');if(!g)continue;
   const sem=g.semantics||{},S=sem.surfaces||[],vals=sem.values||[];
   g.boundaries.forEach((shell,si)=>shell.forEach((face,fi)=>{const ty=(S[vals[si]&&vals[si][fi]]||{}).type||'WallSurface';
    const rings=face.map(r=>r.map(k=>V[k]));if(ty==='GroundSurface'){foot.push(rings.map(r=>r.map(p=>[p[0],p[1]])));return}
    const sh=ty==='RoofSurface'?.8:1;for(const p of triRing(rings))tri.push(p[0],p[1],Math.max(0,p[2]-g0),sh)}))}
  // geschikt dakoppervlak voor PV: 60% van plat dak, 50% van schuin dak (deel op het noorden valt af), geen glazen daken
  const pvm2=at.b3_is_glas_dak?0:Math.round(.6*(+at.b3_opp_dak_plat||0)+.5*(+at.b3_opp_dak_schuin||0));
  if(parts){P[pid]={tri:extrude(parts),foot,parts,bj:+at.oorspronkelijkbouwjaar||0,pvm2};continue}
  if(!tri.length)continue;P[pid]={tri:new Float32Array(tri),foot,bj:+at.oorspronkelijkbouwjaar||0,pvm2}}}

/* ---------- BGT ---------- */
// BGT-vlakken lopen vaak ver buiten de buurt door (water, doorgaande wegen): knippen op de buurt plus marge en vereenvoudigen (0,3 m)
function clipRect(r,[x0,y0,x1,y1]){let o=r;for(const[ax,lim,keep]of[[0,x0,1],[0,x1,-1],[1,y0,1],[1,y1,-1]]){const inp=o;o=[];if(!inp.length)break;
  for(let i=0;i<inp.length;i++){const P1=inp[i],P0=inp[(i+inp.length-1)%inp.length],in1=(P1[ax]-lim)*keep>=0,in0=(P0[ax]-lim)*keep>=0;
   if(in1!==in0){const t=(lim-P0[ax])/(P1[ax]-P0[ax]),q=[P0[0]+(P1[0]-P0[0])*t,P0[1]+(P1[1]-P0[1])*t];o.push(q)}if(in1)o.push(P1)}}return o}
function simplify(r,tol=.3){if(r.length<5)return r;const keep=new Uint8Array(r.length);keep[0]=keep[r.length-1]=1;const st=[[0,r.length-1]];
 while(st.length){const[a,b]=st.pop();let mx=0,mi=-1;const[ax,ay]=r[a],[bx,by]=r[b],dx=bx-ax,dy=by-ay,L=Math.hypot(dx,dy)||1e-9;
  for(let i=a+1;i<b;i++){const d=Math.abs(dy*(r[i][0]-ax)-dx*(r[i][1]-ay))/L;if(d>mx){mx=d;mi=i}}if(mx>tol){keep[mi]=1;st.push([a,mi],[mi,b])}}
 return r.filter((p,i)=>keep[i])}
function simplifyRing(r){ // gesloten ring: splitsen op het verste punt, beide helften vereenvoudigen
 const pts=(r.length>1&&r[0][0]===r[r.length-1][0]&&r[0][1]===r[r.length-1][1])?r.slice(0,-1):r.slice();if(pts.length<3)return[];
 let m=0,md=-1;for(let i=1;i<pts.length;i++){const d=(pts[i][0]-pts[0][0])**2+(pts[i][1]-pts[0][1])**2;if(d>md){md=d;m=i}}
 const A=simplify(pts.slice(0,m+1)),B=simplify(pts.slice(m).concat([pts[0]]));return A.concat(B.slice(1))}
function cleanPoly(pg,rect){const out=[];for(const r of pg){let c=clipRect(r,rect);if(c.length<3){if(!out.length)return null;continue}c=simplifyRing(c);if(c.length<4){if(!out.length)return null;continue}out.push(c)}return out.length?out:null}
async function loadBgt(){const bb=G.bb.map(v=>v.toFixed(6)).join(','),out={weg:[],pad:[],water:[],groen:[],erf:[]};
 const c0=XY(G.bb[0],G.bb[1]),c1=XY(G.bb[2],G.bb[3]),rect=[c0[0]-40,c0[1]-40,c1[0]+40,c1[1]+40];
 for(const c in BGTC){
  const take=fs=>{for(const f of fs){const p=f.properties||{};if(p.termination_date||(p.status&&p.status!=='bestaand')||!f.geometry)continue;
   if(+p.relatieve_hoogteligging>0)continue;
   let k=BGTC[c];if(k==='weg'&&/fiets|voet|ruiter|voetgangers|woonerf/.test(p.functie||''))k='pad';
   if(k==='weg'&&/berm|verkeerseiland/.test(p.functie||''))continue;
   const ps=f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.type==='MultiPolygon'?f.geometry.coordinates:[];
   for(const pg of ps){const c=cleanPoly(pg.map(r=>r.map(([lo,la])=>XY(lo,la))),rect);if(c)out[k].push(c)}}};
  try{await pages(`${BGT}${c}/items?f=json&limit=1000&bbox=${bb}`,'BGT '+c,80,take)}catch(e){if(c==='wegdeel'||c==='waterdeel')throw e}}
 return out}

/* ---------- bouwvlakken (bestemmingsplannen via WMS) ---------- */
// IMRO-standaardkleuren van enkelbestemmingen: waar bebouwing past (ja) of een planwijziging vraagt (nee)
const IMRO=[[[255,255,0],'ja','Wonen'],[[255,190,135],'ja','Gemengd'],[[220,155,120],'ja','Maatschappelijk'],[[180,95,210],'ja','Bedrijf'],[[255,200,190],'ja','Centrum'],
 [[235,195,215],'ja','Kantoor'],[[255,160,150],'ja','Detailhandel'],[[255,105,35],'ja','Horeca'],[[240,145,190],'ja','Dienstverlening'],
 [[205,205,205],'nee','Verkeer'],[[175,205,225],'nee','Water'],[[40,200,70],'nee','Groen'],[[200,215,110],'nee','Tuin'],[[130,165,40],'nee','Sport'],[[235,240,210],'nee','Agrarisch']];
async function wmsImage(layer,b,W,H){const u=`${PLU}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${layer}&STYLES=&CRS=CRS:84&BBOX=${b.join(',')}&WIDTH=${W}&HEIGHT=${H}&FORMAT=image/png&TRANSPARENT=true`;
 const r=await fetch(u);if(!r.ok)throw new Error('HTTP '+r.status);const bmp=await createImageBitmap(await r.blob());
 const cv=document.createElement('canvas');cv.width=W;cv.height=H;const cx=cv.getContext('2d');cx.drawImage(bmp,0,0);return cx.getImageData(0,0,W,H).data}
async function loadPlan(){
 const pad=.0012,b=[G.bb[0]-pad,G.bb[1]-pad,G.bb[2]+pad,G.bb[3]+pad],wm=(b[2]-b[0])*G.kx,hm=(b[3]-b[1])*G.ky,sc=Math.max(1.5,Math.max(wm,hm)/2048),W=Math.round(wm/sc),H=Math.round(hm/sc);
 const px=(lon,lat)=>{const x=Math.floor((lon-b[0])/(b[2]-b[0])*W),y=Math.floor((b[3]-lat)/(b[3]-b[1])*H);return x>=0&&y>=0&&x<W&&y<H?y*W+x:-1};
 // bouwvlakken zijn alleen als omtrek getekend: wat niet vanaf de rand bereikbaar is, ligt binnen een bouwvlak
 const d=await wmsImage('bouwvlak',b,W,H),ink=new Uint8Array(W*H);let nInk=0;for(let k=0;k<W*H;k++)if(d[k*4+3]>24){ink[k]=1;nInk++}
 const out=new Uint8Array(W*H),st=[];const push=k=>{if(!ink[k]&&!out[k]){out[k]=1;st.push(k)}};
 for(let x=0;x<W;x++){push(x);push((H-1)*W+x)}for(let y=0;y<H;y++){push(y*W);push(y*W+W-1)}
 while(st.length){const k=st.pop(),x=k%W,y=(k-x)/W;if(x>0)push(k-1);if(x<W-1)push(k+1);if(y>0)push(k-W);if(y<H-1)push(k+W)}
 let e=null;try{e=await wmsImage('enkelbestemming',b,W,H)}catch(er){e=null}
 const cat=k=>{if(!e||k<0)return null;const near=[k,k-1,k+1,k-W,k+W,k-2,k+2,k-2*W,k+2*W];
  for(const q of near){if(q<0||q>=W*H||e[q*4+3]<200)continue;const r=e[q*4],g=e[q*4+1],bl=e[q*4+2];if(r+g+bl<120)continue;
   let best=null,bd=1e9;for(const c of IMRO){const dd=(c[0][0]-r)**2+(c[0][1]-g)**2+(c[0][2]-bl)**2;if(dd<bd){bd=dd;best=c}}if(bd<900)return best[1]}return null};
 return{nInk,hasE:!!e,inside:(lon,lat)=>{const k=px(lon,lat);return k>=0&&!out[k]},cat:(lon,lat)=>cat(px(lon,lat))}}
async function bestemming(lon,lat){const e=.00008;
 const u=`${PLU}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetFeatureInfo&LAYERS=enkelbestemming&QUERY_LAYERS=enkelbestemming&STYLES=&CRS=CRS:84&BBOX=${lon-e},${lat-e},${lon+e},${lat+e}&WIDTH=101&HEIGHT=101&I=50&J=50&INFO_FORMAT=application/json&FEATURE_COUNT=3`;
 const j=await getJSON(u),f=(j.features||[])[0];if(!f)return null;const p=f.properties||{};
 return p.naam||p.bestemmingshoofdgroep||p.hoofdgroep||p.typeplanobject||null}

/* ---------- raster: waar mag/kan gebouwd worden ---------- */
// 0 = niet (weg, water, buiten buurt), 1 = vrij maar buiten bouwvlak, 2 = vrij en binnen bouwvlak; pandbezetting apart
let stat=null,pcell={};
function rasterize(polys,fn){for(const p of polys){let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const[x,y]of p[0]){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}
 const i0=Math.max(0,Math.floor((x0-G.x0)/TILE)-1),i1=Math.min(ST.N-1,Math.ceil((x1-G.x0)/TILE)+1),j0=Math.max(0,Math.floor((G.y1-y1)/TILE)-1),j1=Math.min(ST.N-1,Math.ceil((G.y1-y0)/TILE)+1);
 for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++){const[cx,cy]=cellXY(i,j);let hit=0;for(const[dx,dy]of[[0,0],[-4,-4],[4,-4],[-4,4],[4,4]])if(inPoly([cx+dx,cy+dy],p))hit++;if(hit>=2)fn(i,j)}}}
let planCells=null;
function buildStatic(bgt){const N=ST.N;stat=new Uint8Array(N*N);const pc=new Uint8Array(N*N);
 const polyXY=G.poly.map(p=>p.map(r=>r.map(([lo,la])=>XY(lo,la))));
 // per kolom de snijpunten met de buurtgrens; ertussen ligt het vak binnen de buurt
 const kol=i=>{const x=G.x0+i*TILE,b=new Uint8Array(N);for(const p of polyXY){const y=[];for(const r of p)for(let a=0,c=r.length-1;a<r.length;c=a++){const[xa,ya]=r[a],[xb,yb]=r[c];if((xa>x)!==(xb>x))y.push(ya+(x-xa)/(xb-xa)*(yb-ya))}
  y.sort((a,b)=>b-a);for(let k=0;k+1<y.length;k+=2)for(let j=Math.max(0,Math.ceil((G.y1-y[k])/TILE)),e=Math.min(N-1,Math.floor((G.y1-y[k+1])/TILE));j<=e;j++)b[j]=1}return b};
 for(let i=0;i<N;i++){const bin=kol(i);for(let j=0;j<N;j++){if(!bin[j])continue;const[cx,cy]=cellXY(i,j);
  let v=1;if(planCells&&planCells.length===N*N)v=planCells[j*N+i]||1;else if(plan){const ll=LL(cx,cy);v=plan.inside(...ll)?2:plan.cat(...ll)==='nee'?3:1}stat[j*N+i]=v;pc[j*N+i]=v}}
 if(!(planCells&&planCells.length===N*N))planCells=planOK?pc:null;
 if(bgt)for(const k in BLOCK)rasterize(bgt[k],(i,j)=>{stat[j*N+i]=0});
 pcell={};for(const pid in P){const c=[];rasterize(P[pid].foot,(i,j)=>c.push(j*N+i));pcell[pid]=c}}
function cell(i,j){if(!stat||i<0||j<0||i>=ST.N||j>=ST.N)return 0;const k=j*ST.N+i;return occ[k]?0:stat[k]}
let occ=new Uint8Array(0);
function refreshOcc(state){if(!ST||!G)return;occ=new Uint8Array(ST.N*ST.N);for(const pid of present(state))for(const k of pcell[pid]||[])occ[k]=1}
function present(state){const gone=new Set(state.geo.sloop||[]),out=[];for(const pid in P)if(!gone.has(pid))out.push(pid);return out}

/* ---------- 3D ---------- */
// kl(pid): eigen kleur per pand als [r,g,b]
function geomFor(pids,kl){let n=0;for(const p of pids)if(P[p])n+=P[p].tri.length/4;if(!n)return null;
 const pos=new Float32Array(n*3),col=new Float32Array(n*3);let k=0;
 for(const p of pids){const t=P[p]&&P[p].tri;if(!t)continue;const c=kl?kl(p):[1,1,1];for(let a=0;a<t.length;a+=4){pos[k*3]=sx(t[a]);pos[k*3+1]=t[a+2]+.3;pos[k*3+2]=sz(t[a+1]);for(let i=0;i<3;i++)col[k*3+i]=t[a+3]*c[i];k++}}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('color',new THREE.BufferAttribute(col,3));g.computeVertexNormals();return g}
function groundMesh(bgt,dark){const grp=new THREE.Group();if(!bgt)return grp;const order=['groen','erf','water','pad','weg'];
 order.forEach((k,li)=>{const sh=[];for(const p of bgt[k]){const s=new THREE.Shape(p[0].map(([x,y])=>new THREE.Vector2(sx(x),-sz(y))));for(const h of p.slice(1))s.holes.push(new THREE.Path(h.map(([x,y])=>new THREE.Vector2(sx(x),-sz(y)))));sh.push(s)}
  if(!sh.length)return;const g=new THREE.ShapeGeometry(sh);g.rotateX(-Math.PI/2);
  const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:dark?new THREE.Color(COL[k]).multiplyScalar(.55):COL[k],roughness:.95}));m.position.y=.05+li*.03;m.receiveShadow=true;m.userData.bgt=k;grp.add(m)});
 return grp}
let BGTD=null;
function drawGround(scene,parent,dark){weg(ground);ground=groundMesh(BGTD,dark);parent.add(ground);drawOverlay(parent)}
// andere grondkleuren zolang de tijdlijn aan staat; zonder argument weer de gewone
function grondkleur(K,dark){if(ground)for(const m of ground.children){const k=m.userData.bgt;m.material.color.set(K?K[k]||K.weg:COL[k]);if(!K&&dark)m.material.color.multiplyScalar(.55)}}
// grootste deel van een pand in het 3D-beeld: omtrek r, hoogte h, oppervlak a (m²) en zwaartepunt c
function pand(pid){const p=P[pid];if(!p)return null;const L=p.parts||p.foot.map(f=>[8,f]);let b=null,ba=-1;for(const[h,r]of L){const a=Math.abs(sArea(r[0]));if(a>ba){ba=a;b=[h,r[0]]}}if(!b)return null;
 const r=b[1].map(([x,y])=>[sx(x),sz(y)]),[ox,oz]=r[0];let s=0,x=0,z=0;for(let i=0,j=r.length-1;i<r.length;j=i++){const ax=r[j][0]-ox,az=r[j][1]-oz,bx=r[i][0]-ox,bz=r[i][1]-oz,k=ax*bz-bx*az;s+=k;x+=(ax+bx)*k;z+=(az+bz)*k}
 return{r,h:b[0]+.3,a:ba,c:Math.abs(s)>1e-6?[ox+x/s/3,oz+z/s/3]:r[0]}}
let ovParent=null,ovOn=false;
function drawOverlay(parent){ovParent=parent||ovParent;weg(overlay);overlay=null;if(!ovOn||!stat||!ovParent)return;
 const cols={1:new THREE.Color('#f35279'),2:new THREE.Color('#2a9d4b'),3:new THREE.Color('#e0602a')},list=[];for(let j=0;j<ST.N;j++)for(let i=0;i<ST.N;i++){const v=cell(i,j);if(v)list.push([i,j,v])}
 const m=new THREE.InstancedMesh(new THREE.PlaneGeometry(TILE-1.6,TILE-1.6).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({transparent:true,opacity:.45,depthWrite:false}),Math.max(1,list.length));
 const o=new THREE.Object3D();list.forEach(([i,j,v],k)=>{const[cx,cy]=cellXY(i,j);o.position.set(sx(cx),.32,sz(cy));o.updateMatrix();m.setMatrixAt(k,o.matrix);m.setColorAt(k,cols[v])});
 m.count=list.length;m.instanceColor&&(m.instanceColor.needsUpdate=true);overlay=m;ovParent.add(m)}
function wis(){weg(orphanG);orphanG=null;weg(overlay);overlay=null} // panden en bouwruimte van de vorige buurt weghalen
function orphans(state,parent){weg(orphanG);orphanG=null;if(!G||!ST)return;
 const claimed=new Set();for(const o of state.objs)for(const p of o.pids||[])claimed.add(p);const gone=new Set(state.geo.sloop||[]);
 const ids=Object.keys(P).filter(p=>!claimed.has(p)&&!gone.has(p)),g=geomFor(ids);if(!g)return;
 orphanG=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:'#c9ccd1',vertexColors:true,roughness:.9}));orphanG.castShadow=orphanG.receiveShadow=true;parent.add(orphanG)}

/* ---------- publieke API ---------- */
function frame(){let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const p of G.poly)for(const[x,y]of p[0]){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
 G.bb=[x0,y0,x1,y1];const c=XY((x0+x1)/2,(y0+y1)/2);G.cx=c[0];G.cy=c[1]}
/* buurtpakket: export en import van de kaartlagen (blokvormen, wegen/water, planwaarden per cel) */
const b64=u=>{let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s)};
const unb64=s=>{const b=atob(s),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u};
const rnd=pg=>pg.map(r=>r.map(([x,y])=>[r1(x),r1(y)]));
function dump(){return{v:1,lod:LOD(),n:ST.N,info:{bgt:bgtOK,plan:planOK,bag3d:bag3dOK,msg:err},
 p:Object.entries(P).filter(([k,v])=>v.parts).map(([k,v])=>[k,v.bj,v.parts,v.pvm2]),
 bgt:BGTD?{weg:BGTD.weg.map(rnd),pad:BGTD.pad.map(rnd),water:BGTD.water.map(rnd)}:null,plan:planCells?b64(planCells):null}}
function loadPack(state,pk){ST={N:state.n};G=state.geo;ready=false;for(const k in P)delete P[k];plan=null;frame();
 for(const[pid,bj,parts,pvm2]of pk.p||[])P[pid]={tri:extrude(parts),foot:parts.map(x=>x[1]),parts,bj,pvm2:pvm2==null?null:pvm2};
 BGTD=pk.bgt?{weg:pk.bgt.weg,pad:pk.bgt.pad,water:pk.bgt.water,groen:[],erf:[]}:null;
 const inf=pk.info||{};bgtOK=!!inf.bgt;planOK=!!inf.plan;bag3dOK=!!inf.bag3d;err=inf.msg||'';
 planCells=pk.plan&&pk.n===state.n?unb64(pk.plan):null;if(!planCells)planOK=false;
 buildStatic(BGTD);refreshOcc(state);ready=bag3dOK;return{n:Object.keys(P).length,bgt:bgtOK,plan:planOK,msg:err,pakket:true}}
/* Meerdere buurtpakketten in één stelsel, voor een gebied dat over buurtgrenzen loopt. delen = [{g: stelsel van de buurt, pk: pakket.geo}] */
function voegSamen(geo,n,delen){const x1=geo.x0+(n-1)*TILE,y0=geo.y1-(n-1)*TILE,rect=[geo.x0-20,y0-20,x1+20,geo.y1+20],pd=new Map(),bgt={weg:[],pad:[],water:[]},plan=new Uint8Array(n*n),info={bgt:true,plan:false,bag3d:true,msg:''},gezien=new Set();
 for(const{g,pk}of delen){const tx=x=>(x/g.kx+g.lon0-geo.lon0)*geo.kx,ty=y=>(y/g.ky+g.lat0-geo.lat0)*geo.ky,R=r=>r.map(([x,y])=>[r1(tx(x)),r1(ty(y))]);
  for(const[pid,bj,parts,pv]of pk.p||[]){if(pd.has(pid))continue;const q=parts.map(([h,rs])=>[h,rs.map(R)]);if(q.some(([,rs])=>rs[0].some(([x,y])=>x>rect[0]&&x<rect[2]&&y>rect[1]&&y<rect[3])))pd.set(pid,[pid,bj,q,pv])}
  for(const k in bgt)for(const pg of pk.bgt&&pk.bgt[k]||[]){const c=cleanPoly(pg.map(R),rect);if(!c)continue;const s=k+c[0].slice(0,3).join();if(!gezien.has(s)){gezien.add(s);bgt[k].push(c)}}
  if(pk.plan){info.plan=true;const u=unb64(pk.plan);for(let j=0;j<n;j++)for(let i=0;i<n;i++){if(plan[j*n+i])continue;const x=((geo.x0+i*TILE)/geo.kx+geo.lon0-g.lon0)*g.kx,y=((geo.y1-j*TILE)/geo.ky+geo.lat0-g.lat0)*g.ky,a=Math.round((x-g.x0)/TILE),b=Math.round((g.y1-y)/TILE);if(a>=0&&b>=0&&a<pk.n&&b<pk.n)plan[j*n+i]=u[b*pk.n+a]}}}
 return{v:1,n,info,p:[...pd.values()],bgt,plan:info.plan?b64(plan):null}}
async function load(state,st){ST={N:state.n};G=state.geo;status=st||status;ready=false;err='';for(const k in P)delete P[k];BGTD=null;plan=null;planCells=null;
 let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const p of G.poly)for(const[x,y]of p[0]){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
 G.bb=[x0,y0,x1,y1];const c=XY((x0+x1)/2,(y0+y1)/2);G.cx=c[0];G.cy=c[1];const msgs=[];
 try{status('3DBAG-gebouwen ophalen…');
  const corners=[[x0,y0],[x1,y0],[x0,y1],[x1,y1]].map(p=>wgs2rd(...p)),xs=corners.map(c=>c[0]),ys=corners.map(c=>c[1]);
  const bb=[Math.min(...xs)-15,Math.min(...ys)-15,Math.max(...xs)+15,Math.max(...ys)+15].map(v=>v.toFixed(1)).join(',');
  const A=affineRD();let u=`${BAG3D}?bbox=${bb}&limit=100`,n=0,p=0;
  while(u&&p<150){let j=await getJSON(u);const tf=j.metadata&&j.metadata.transform,fs=j.features||[],trans=new Map(fs.map(f=>[f,tf]));n+=fs.length;
   parse3dbag(fs,trans,A);const nx=(j.links||[]).find(l=>l.rel==='next');u=nx?nx.href:null;j=null;p++;status(`3DBAG-gebouwen: ${n} opgehaald en omgezet…`)}
  bag3dOK=true}
 catch(e){bag3dOK=false;msgs.push('3DBAG niet bereikbaar ('+e.message+')')}
 try{status('Wegen, water en groen ophalen (BGT)…');BGTD=await loadBgt();bgtOK=true}catch(e){bgtOK=false;msgs.push('BGT niet bereikbaar ('+e.message+')')}
 try{status('Bouwvlakken ophalen (bestemmingsplannen)…');plan=await loadPlan();planOK=plan.nInk>0||plan.hasE;if(!planOK){plan=null;msgs.push('geen bestemmingsplan gevonden voor deze buurt')}}catch(e){plan=null;planOK=false;msgs.push('bestemmingsplannen niet bereikbaar ('+e.message+')')}
 buildStatic(BGTD);refreshOcc(state);ready=bag3dOK;err=msgs.join('; ');
 return{n:Object.keys(P).length,bgt:bgtOK,plan:planOK,msg:err}}
function setN(n){if(ST)ST.N=n;if(G&&stat&&stat.length!==n*n)buildStatic(BGTD)}
function link(o,g,mat){if(!G||!ST)return false;const geo=geomFor(o.pids||[]);if(!geo)return false;const m=new THREE.Mesh(geo,mat);m.castShadow=m.receiveShadow=true;g.add(m);return true}
return{klaar:()=>!!(G&&ST),geomFor,grondkleur,pand,panden:state=>present(state),wees:v=>{if(orphanG)orphanG.visible=v},wereld:(lon,lat)=>{const[x,y]=XY(lon,lat);return[sx(x),sz(y)]},wis,load,loadPack,voegSamen,dump,setN,link,cell,refreshOcc,orphans,drawGround,drawOverlay,setOverlay:(v,state)=>{ovOn=v;if(state)refreshOcc(state);drawOverlay()},overlayOn:()=>ovOn,
 isReady:()=>ready,has:pid=>!!P[pid],pvm2:pid=>P[pid]&&P[pid].pvm2!=null?P[pid].pvm2:null,info:()=>({bgt:bgtOK,plan:planOK,bag3d:bag3dOK,msg:err,n:Object.keys(P).length}),
 bestemming:(i,j)=>{const[x,y]=cellXY(i,j);return bestemming(...LL(x,y))},cellLL:(i,j)=>LL(...cellXY(i,j)),rd2wgs,wgs2rd}
})();
