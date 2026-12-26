/* Energie Buurtlab stroomlaag: de kabels van trafo naar gebouw in het 3D-beeld, met de stroom die er op één moment doorheen loopt.
   Per trafo vormen de kabels een boom. Elk punt heeft één ouder en het stuk kabel ertussen draagt de som van alles wat erachter hangt.
   Positief = van de trafo naar de gebouwen, negatief = zonnestroom terug naar de trafo. */
window.BuurtStroom=(()=>{
const Y=.55; // hoogte van de kabels boven de grond
let M=null;

/* ---------- boom ---------- */
// boom uit kabels/<buurt>.json (tools/kabelroutes.py); wereld(lon,lat) -> [x,z]
function lees(rec,o,wereld){let a=rec[0],b=rec[1];const X=[],Z=[],ou=[],A=[a],B=[b],zet=p=>{const[x,z]=wereld(o[0]/1e6+a*2e-6,o[1]/1e6+b*2e-6);X.push(x);Z.push(z);ou.push(p)};zet(-1);
 for(let t=2;t<rec.length;t++){const T=rec[t];let p=T[0];a=A[p];b=B[p];for(let k=1;k<T.length;k+=2){a+=T[k];b+=T[k+1];zet(p);A.push(a);B.push(b);p=X.length-1}}
 return{X,Z,ou}}
// zonder kabels, op een echte kaart: elk gebouw recht naar het dichtstbijzijnde punt dat al vastzit
function schets(x,z,L){const X=[x],Z=[z],ou=[-1],n=L.length,af=new Float64Array(n).fill(Infinity),bij=new Int32Array(n),vast=new Uint8Array(n);let k=0;
 for(let s=0;s<n;s++){let b=-1;for(let i=0;i<n;i++){if(vast[i])continue;const d=Math.hypot(L[i].x-X[k],L[i].z-Z[k]);if(d<af[i]){af[i]=d;bij[i]=k}if(b<0||af[i]<af[b])b=i}
  vast[b]=1;X.push(L[b].x);Z.push(L[b].z);ou.push(bij[b]);k=X.length-1}
 return{X,Z,ou}}
// eigen ontwerp op het kavelraster: een hoofdkabel langs de kolom van de trafo, met per rij kavels een zijtak door de straat
function raster(x,z,L){const X=[x],Z=[z],ou=[-1],zet=(a,b,o)=>{X.push(a);Z.push(b);ou.push(o);return X.length-1},R=new Map();for(const p of L)(R.get(p.z)||R.set(p.z,[]).get(p.z)).push(p.x);
 for(const kant of[-1,1]){let o=0;for(const r of[...R.keys()].filter(r=>kant<0?r<z:r>=z).sort((a,b)=>kant*(a-b))){o=zet(x,r,o);for(const h of[-1,1]){const u=R.get(r).filter(v=>h*(v-x)>0).sort((a,b)=>h*(a-b));if(u.length)zet(u[u.length-1],r,o)}}}
 return{X,Z,ou}}
// hangt de punten aan het dichtstbijzijnde stuk kabel; p.k wordt het nummer van het punt in de nieuwe boom. Verder dan max m: route onbekend, telt alleen mee bij de trafo
function hecht(T,L,max){const n=T.X.length,op=Array.from({length:n},()=>[]);
 for(const p of L){let bd=n>1?Infinity:(p.x-T.X[0])**2+(p.z-T.Z[0])**2,bi=0,bf=0;for(let i=1;i<n;i++){const o=T.ou[i],ax=T.X[o],az=T.Z[o],dx=T.X[i]-ax,dz=T.Z[i]-az,q=dx*dx+dz*dz,f=q>0?Math.max(0,Math.min(1,((p.x-ax)*dx+(p.z-az)*dz)/q)):0,d=(ax+f*dx-p.x)**2+(az+f*dz-p.z)**2;if(d<bd){bd=d;bi=i;bf=f}}p.los=bd>max*max;op[p.los?0:bi].push([bf,p])}
 const X=[],Z=[],ou=[],nr=new Int32Array(n),zet=(x,z,o)=>{X.push(x);Z.push(z);ou.push(o);return X.length-1};nr[0]=zet(T.X[0],T.Z[0],-1);for(const[,p]of op[0])p.k=0;
 for(let i=1;i<n;i++){let o=nr[T.ou[i]],lf=0;const ax=T.X[T.ou[i]],az=T.Z[T.ou[i]],dx=T.X[i]-ax,dz=T.Z[i]-az,l=Math.hypot(dx,dz),eind=[];
  for(const[f,p]of op[i].sort((a,b)=>a[0]-b[0])){if((1-f)*l<=1){eind.push(p);continue}if((f-lf)*l>1){o=zet(ax+dx*f,az+dz*f,o);lf=f}p.k=o}
  nr[i]=zet(T.X[i],T.Z[i],o);for(const p of eind)p.k=nr[i]}
 return{X,Z,ou}}
function opRand(r,x,z){let bd=Infinity,b=[x,z];for(let i=0,j=r.length-1;i<r.length;j=i++){const[ax,az]=r[j],dx=r[i][0]-ax,dz=r[i][1]-az,q=dx*dx+dz*dz,f=q>0?Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/q)):0,u=ax+f*dx,v=az+f*dz,d=(u-x)**2+(v-z)**2;if(d<bd){bd=d;b=[u,v]}}return b}

/* ---------- tekenen ---------- */
/* Elk stuk kabel is één vierhoek met een breedte in beeldpunten: de wortel uit het vermogen. De lichtpulsen lopen met de stroom mee. */
const VS=`attribute vec3 va,vb;attribute vec2 vs;attribute float vf,vz;uniform vec2 res;uniform float dik,wmin,wmax,near;varying float vX,vY,vL,vH,vS,vM,vF,vZ;
void main(){vec4 A=modelViewMatrix*vec4(va,1.),B=modelViewMatrix*vec4(vb,1.),A0=A,B0=B;float n=-near,ta=0.,tb=1.;
 if((A.z>n&&B.z>n)||vz<.01){gl_Position=vec4(2.,2.,2.,1.);return;}
 if(A0.z>n){ta=(n-A0.z)/(B0.z-A0.z);A=mix(A0,B0,ta);}else if(B0.z>n){tb=(n-A0.z)/(B0.z-A0.z);B=mix(A0,B0,tb);}
 vec4 a=projectionMatrix*A,b=projectionMatrix*B;vec2 pa=a.xy/a.w*res*.5,pb=b.xy/b.w*res*.5,d=pb-pa;float l=length(d);d=l>1e-3?d/l:vec2(1.,0.);
 float w=clamp(dik*sqrt(abs(vf)),wmin,wmax)*.5,e=position.y,k=e*2.-1.;vec4 p=e<.5?a:b;p.xy+=(d*k*w+vec2(-d.y,d.x)*position.x*(w+.75))/(res*.5)*p.w;gl_Position=p;
 vX=position.x*(w+.75);vY=e<.5?-w:l+w;vL=l;vH=w;vM=(vs.y-vs.x)*(tb-ta)/max(l,1e-3);vS=mix(vs.x,vs.y,e<.5?ta:tb)+k*w*vM;vF=vf;vZ=vz;}`;
const FS=`uniform vec3 heen,terug,heen0,terug0,rust;uniform float per,fase,alfa;varying float vX,vY,vL,vH,vS,vM,vF,vZ;
void main(){float y=vY<0.?vY:max(0.,vY-vL),r=length(vec2(vX,y)),dek=clamp(vH+.75-r,0.,1.);if(dek<=0.)discard;
 float dir=vF<0.?-1.:1.,u=fract((dir*vS+abs(vX)*vM*.9)/per-fase),kop=smoothstep(1.,.9,u)*u*u,s=clamp(abs(vF)*4.,0.,1.);
 vec3 c=vF<0.?mix(terug0,terug,kop):mix(heen0,heen,kop);c=mix(rust,c,s*vZ);gl_FragColor=vec4(c,dek*alfa*mix(.35,1.,vZ));}`;
/* invoer: groepen [{id,x,z,boom?,max}] (max = verste rechte lijn naar een gebouw in m; zonder boom en max een schets met rechte lijnen) en punten [{g: volgnummer groep, o: volgnummer object, x, z, ring?, h?, a: deel van de vraag, b: deel van de zon, w: woningen}].
   ras: eigen ontwerp op het kavelraster. */
function maak(scene,groepen,punten,ras){weg();const G=groepen.map(g=>({...g,L:[]}));for(const p of punten)G[p.g].L.push(p);
 const nx=[],nz=[],no=[],ng=[],van=[],naar=[],s=[]; // punten van alle bomen achter elkaar
 const W=[];for(let g=0;g<G.length;g++){const{x,z,boom,max,L}=G[g];if(!L.length){W.push(-1);continue}
  const T=hecht(boom&&boom.X.length>1?boom:ras?raster(x,z,L):max?{X:[x],Z:[z],ou:[-1]}:schets(x,z,L),L,max||Infinity);
  // takken zonder gebouwen vallen weg
  const n=T.X.length,tel=new Int32Array(n);for(const p of L)tel[p.k]++;for(let i=n-1;i>0;i--)tel[T.ou[i]]+=tel[i];const nr=new Int32Array(n).fill(-1);
  for(let i=0;i<n;i++){if(i&&!tel[i])continue;nr[i]=nx.length;nx.push(T.X[i]);nz.push(T.Z[i]);no.push(i?nr[T.ou[i]]:-1);ng.push(g)}
  W.push(nr[0]);for(const p of L)p.k=nr[p.k]}
 const N=nx.length,af=new Float64Array(N),A=[],B=[],S=[],GR=[],stuk=new Int32Array(N).fill(-1),zet=(a,b,s0,s1,g)=>{A.push(...a);B.push(...b);S.push(s0,s1);GR.push(g);return GR.length-1};
 for(let i=0;i<N;i++){const o=no[i];if(o<0)continue;af[i]=af[o]+Math.hypot(nx[i]-nx[o],nz[i]-nz[o]);stuk[i]=zet([nx[o],Y,nz[o]],[nx[i],Y,nz[i]],af[o],af[i],ng[i])}
 const nK=GR.length;
 for(const p of punten){p.s=p.d=-1;if(p.los)continue;const x=nx[p.k],z=nz[p.k],[ex,ez]=p.ring?opRand(p.ring,x,z):[p.x,p.z],s0=af[p.k],s1=s0+Math.hypot(ex-x,ez-z);p.s=zet([x,Y,z],[ex,Y,ez],s0,s1,p.g);p.e=[ex,ez];
  if(p.b>0&&p.h){const l=Math.hypot(p.x-ex,p.z-ez);p.d=zet([ex,Y,ez],[ex,p.h+.4,ez],s1,s1+p.h,p.g);zet([ex,p.h+.4,ez],[p.x,p.h+.4,p.z],s1+p.h,s1+p.h+l,p.g)}}
 const n=GR.length,geo=new THREE.InstancedBufferGeometry(),F=new Float32Array(n),V=new Float32Array(n).fill(1),ia=(a,k)=>new THREE.InstancedBufferAttribute(a,k);
 geo.setAttribute('position',new THREE.Float32BufferAttribute([-1,0,0,1,0,0,1,1,0,-1,1,0],3));geo.setIndex([0,1,2,0,2,3]);
 geo.setAttribute('va',ia(new Float32Array(A),3));geo.setAttribute('vb',ia(new Float32Array(B),3));geo.setAttribute('vs',ia(new Float32Array(S),2));
 const vf=ia(F,1),vz=ia(V,1);vf.setUsage(THREE.DynamicDrawUsage);geo.setAttribute('vf',vf);geo.setAttribute('vz',vz);geo.instanceCount=n;
 const U={res:{value:new THREE.Vector2(1,1)},dik:{value:.6},wmin:{value:1},wmax:{value:12},near:{value:1},per:{value:20},fase:{value:0},heen:{value:new THREE.Color()},terug:{value:new THREE.Color()},heen0:{value:new THREE.Color()},terug0:{value:new THREE.Color()},rust:{value:new THREE.Color()}},
  mk=(alfa,o)=>{const m=new THREE.Mesh(geo,new THREE.ShaderMaterial({vertexShader:VS,fragmentShader:FS,uniforms:{...U,alfa:{value:alfa}},transparent:true,depthWrite:false,side:THREE.DoubleSide,...o}));m.frustumCulled=false;return m};
 const groep=new THREE.Group(),achter=mk(.3,{depthFunc:THREE.GreaterDepth}),voor=mk(1,{});achter.renderOrder=8;voor.renderOrder=9;groep.add(achter,voor);scene.add(groep);
 M={groep,geo,U,vf,vz,F,V,GR,G,W,N,no,nx,nz,ng,stuk,nK,punten,inj:new Float64Array(N),som:new Float64Array(G.length),won:null};
 const w=new Float64Array(N);for(const p of punten)w[p.k]+=p.w||0;for(let i=N-1;i>=0;i--)if(no[i]>=0)w[no[i]]+=w[i];M.won=w;return M}
/* vraag en zon in kW per object. Telt op vanaf de uiteinden: punten staan altijd na hun ouder. */
function zet(vraag,zon){const{F,inj,punten,no,stuk,N,W,som}=M;inj.fill(0);
 for(const p of punten){const z=zon[p.o]*p.b,v=vraag[p.o]*p.a-z;if(p.s>=0)F[p.s]=v;inj[p.k]+=v;if(p.d>=0)F[p.d]=F[p.d+1]=-z}
 for(let i=N-1;i>=0;i--){const o=no[i];if(o<0)continue;F[stuk[i]]=inj[i];inj[o]+=inj[i]}
 for(let g=0;g<W.length;g++)som[g]=W[g]<0?0:inj[W[g]];M.vf.needsUpdate=true;return som}
// alleen de kabels van één trafo in kleur (g = volgnummer, null = alle); zon- en huisaansluitingen kunnen uit
function toon(g,huizen=true){if(!M)return;for(let i=0;i<M.V.length;i++)M.V[i]=(g==null||M.GR[i]===g?1:.08)*(huizen||i<M.nK?1:0);M.vz.needsUpdate=true}
// het stuk kabel het dichtst bij een punt op de grond
function bij(x,z,r){if(!M)return null;let bd=r*r,b=null;for(let i=0;i<M.N;i++){const o=M.no[i];if(o<0||M.V[M.stuk[i]]<.5)continue;const ax=M.nx[o],az=M.nz[o],dx=M.nx[i]-ax,dz=M.nz[i]-az,q=dx*dx+dz*dz,f=q>0?Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/q)):0,d=(ax+f*dx-x)**2+(az+f*dz-z)**2;if(d<bd){bd=d;b=i}}
 return b===null?null:{kw:M.F[M.stuk[b]],won:M.won[b],g:M.ng[b]}}
function weg(){if(!M)return;if(M.groep.parent)M.groep.parent.remove(M.groep);M.geo.dispose();for(const m of M.groep.children)m.material.dispose();M=null}
return{lees,maak,zet,toon,bij,weg,get M(){return M}}
})();
