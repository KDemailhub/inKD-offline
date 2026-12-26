// teeth (any source) -> measured teeth, gum surface, shading, ready for the scene
import fs from 'fs';import os from 'os';import crypto from 'crypto';import {Worker} from 'worker_threads';import path from 'path';import {createRequire} from 'module';import {pathToFileURL} from 'url';
const [srcMod,srcDir,nm,out]=process.argv.slice(2);
const {MeshoptSimplifier}=await import(pathToFileURL(path.join(nm,'meshoptimizer/index.js')).href);await MeshoptSimplifier.ready;
const {load}=await import(pathToFileURL(path.resolve(srcMod)).href);const J=load(srcDir),T=J.teeth;const t0=Date.now(),lap=s=>console.log(((Date.now()-t0)/1000).toFixed(1)+'s',s);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],ss=(a,b,v)=>{const t=Math.min(1,Math.max(0,(v-a)/(b-a)));return t*t*(3-2*t)};
/* ---- light the meshes: real shape kept to a few hundredths of a millimetre ---- */
for(const t of T){const f=Float32Array.from(t.pos),front=t.n<=3,target=Math.min(t.idx.length,(front?9000:7000)*3);
 const [ni,err]=MeshoptSimplifier.simplify(t.idx,f,3,target,.02);const map=new Int32Array(f.length/3).fill(-1),P=[],C=[],I=new Uint32Array(ni.length);
 for(let k=0;k<ni.length;k++){const v=ni[k];if(map[v]<0){map[v]=P.length/3;P.push(f[3*v],f[3*v+1],f[3*v+2]);C.push(t.cls?t.cls[v]:0)}I[k]=map[v]}
 t.p=Float32Array.from(P);t.i=I;t.c=C;t.err=err}
lap('light meshes '+T.map(t=>t.i.length/3).reduce((a,b)=>a+b));
const local=(t,x,y,z)=>{const d=[x-t.cej[0],y-t.cej[1],z-t.cej[2]];return [dot(d,t.mes),dot(d,t.axis),dot(d,t.labial)]};
const world=(t,X,Y,Z)=>[0,1,2].map(k=>t.cej[k]+t.mes[k]*X+t.axis[k]*Y+t.labial[k]*Z);
function normals(p,I){const n=new Float32Array(p.length);for(let k=0;k<I.length;k+=3){const a=3*I[k],b=3*I[k+1],c=3*I[k+2],ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2],vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2],x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;for(const q of [a,b,c]){n[q]+=x;n[q+1]+=y;n[q+2]+=z}}for(let i=0;i<n.length;i+=3){const l=Math.hypot(n[i],n[i+1],n[i+2])||1;n[i]/=l;n[i+1]/=l;n[i+2]/=l}return n}
for(const t of T)t.nrm=normals(t.p,t.i);
/* ---- distance fields ---- */
const H=.4,B0=[-40,-29.5,-52],N=[200,82,152];const NN=N[0]*N[1]*N[2],at=(i,j,k)=>i+N[0]*(j+N[1]*k);
function triDist(p,a,b,c){const s=(u,v)=>[u[0]-v[0],u[1]-v[1],u[2]-v[2]],ab=s(b,a),ac=s(c,a),ap=s(p,a),d1=dot(ab,ap),d2=dot(ac,ap);let q;
 const L=(o,d,t)=>[o[0]+d[0]*t,o[1]+d[1]*t,o[2]+d[2]*t];
 if(d1<=0&&d2<=0)q=a;else{const bp=s(p,b),d3=dot(ab,bp),d4=dot(ac,bp);if(d3>=0&&d4<=d3)q=b;else{const vc=d1*d4-d3*d2;if(vc<=0&&d1>=0&&d3<=0)q=L(a,ab,d1/(d1-d3));else{const cp=s(p,c),d5=dot(ab,cp),d6=dot(ac,cp);if(d6>=0&&d5<=d6)q=c;else{const vb=d5*d2-d1*d6;if(vb<=0&&d2>=0&&d6<=0)q=L(a,ac,d2/(d2-d6));else{const va=d3*d6-d5*d4;if(va<=0&&d4-d3>=0&&d5-d6>=0)q=L(b,s(c,b),(d4-d3)/((d4-d3)+(d5-d6)));else{const w=1/(va+vb+vc);q=L(L(a,ab,vb*w),ac,vc*w)}}}}}}
 return [Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2]),q]}
function field(t){const D=new Float32Array(NN).fill(1e3),near=new Int32Array(NN).fill(-1),p=t.p,I=t.i,R=1.3;
 for(let f=0;f<I.length;f+=3){const v=[0,1,2].map(k=>[p[3*I[f+k]],p[3*I[f+k]+1],p[3*I[f+k]+2]]);const lo=[0,1,2].map(k=>Math.max(0,Math.floor((Math.min(v[0][k],v[1][k],v[2][k])-R*H-B0[k])/H))),hi=[0,1,2].map(k=>Math.min(N[k]-1,Math.ceil((Math.max(v[0][k],v[1][k],v[2][k])+R*H-B0[k])/H)));
  for(let k=lo[2];k<=hi[2];k++)for(let j=lo[1];j<=hi[1];j++)for(let i=lo[0];i<=hi[0];i++){const q=[B0[0]+i*H,B0[1]+j*H,B0[2]+k*H],[d,c]=triDist(q,...v),g=at(i,j,k);if(d<Math.abs(D[g])-1e-9){const nx=[0,1,2].map(e=>t.nrm[3*I[f]+e]+t.nrm[3*I[f+1]+e]+t.nrm[3*I[f+2]+e]),sg=dot([q[0]-c[0],q[1]-c[1],q[2]-c[2]],nx)>=0?1:-1;D[g]=sg*d;near[g]=f}}}
 // inside or outside for the far cells: flood from the corner through cells with no surface near
 const out=new Uint8Array(NN),st=[0];out[0]=1;while(st.length){const g=st.pop(),i=g%N[0],j=((g/N[0])|0)%N[1],k=(g/(N[0]*N[1]))|0;for(const [a,b,c] of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]){const x=i+a,y=j+b,z=k+c;if(x<0||y<0||z<0||x>=N[0]||y>=N[1]||z>=N[2])continue;const e=at(x,y,z);if(!out[e]&&near[e]<0){out[e]=1;st.push(e)}}}
 const A=new Float32Array(NN);for(let g=0;g<NN;g++)A[g]=near[g]>=0?Math.abs(D[g]):1e3;
 // sweep the distance outwards
 for(let s=0;s<8;s++){const X=s&1,Y=s&2,Z=s&4;for(let c=0;c<N[2];c++)for(let b=0;b<N[1];b++)for(let a=0;a<N[0];a++){const i=X?N[0]-1-a:a,j=Y?N[1]-1-b:b,k=Z?N[2]-1-c:c,g=at(i,j,k);if(near[g]>=0)continue;
  const m=[Math.min(i?A[g-1]:1e3,i<N[0]-1?A[g+1]:1e3),Math.min(j?A[g-N[0]]:1e3,j<N[1]-1?A[g+N[0]]:1e3),Math.min(k?A[g-N[0]*N[1]]:1e3,k<N[2]-1?A[g+N[0]*N[1]]:1e3)].sort((x,y)=>x-y);if(m[0]>900)continue;
  let u=m[0]+H;if(u>m[1]){u=(m[0]+m[1]+Math.sqrt(Math.max(0,2*H*H-(m[0]-m[1])**2)))/2;if(u>m[2]){const S=m[0]+m[1]+m[2];u=(S+Math.sqrt(Math.max(0,S*S-3*(m[0]**2+m[1]**2+m[2]**2-H*H))))/3}}if(u<A[g])A[g]=u}}
 for(let g=0;g<NN;g++)D[g]=near[g]>=0?D[g]:(out[g]?A[g]:-A[g]);return D}
// the slow part: one worker per tooth, and kept on disk while the teeth stay the same
const key=crypto.createHash('sha1');for(const t of T){key.update(Buffer.from(t.p.buffer));key.update(Buffer.from(t.i.buffer))}key.update(field.toString()+JSON.stringify([H,B0,N]));const cache=path.join(path.dirname(out),'df-'+key.digest('hex').slice(0,12)+'.bin');let F;
if(fs.existsSync(cache)){const b=fs.readFileSync(cache),a=new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length));F=T.map((_,n)=>a.subarray(n*NN,(n+1)*NN))}
else{const code='const {parentPort,workerData:w}=require("worker_threads");const {H,B0,N}=w,NN=N[0]*N[1]*N[2],at=(i,j,k)=>i+N[0]*(j+N[1]*k),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];'+triDist.toString()+field.toString()+';const r=field(w.t);parentPort.postMessage(r,[r.buffer])';const q=T.map((t,n)=>n);F=[];const one=async()=>{while(q.length){const n=q.shift(),t=T[n];F[n]=await new Promise((a,b)=>{const w=new Worker(code,{eval:true,workerData:{H,B0,N,t:{p:t.p,i:t.i,nrm:t.nrm}}});w.once('message',a);w.once('error',b)})}};await Promise.all(Array.from({length:Math.max(2,Math.min(5,os.cpus().length-3))},one));const f=fs.openSync(cache,'w');for(const a of F)fs.writeSync(f,Buffer.from(a.buffer,a.byteOffset,a.byteLength));fs.closeSync(f)}
lap('distance fields');
/* ---- the gum: follows each neck, fills between roots ---- */
const smin=(a,b,k)=>{const h=Math.max(k-Math.abs(a-b),0)/k;return Math.min(a,b)-h*h*k*.25},smax=(a,b,k)=>-smin(-a,-b,k);
const above=(t,x,y,z)=>{const l=local(t,x,y,z),Z=l[2],az=Math.atan2(Z,l[0]*1.25),c=Math.cos(az),q=Math.abs(c),fr=t.n<=2,line=(c>0?t.cm:t.cd)*q**(fr?3.4:2.4)+(fr?1.1:t.n===3?.6:.2)*q**7;return l[1]-(line+(fr?1.75:1.15))};
const curveAt=(()=>{const L=[];for(let x=0;x<=26.6;x+=.1)L.push([x,-J.curve(x)-2.5]);return L})();
const ridge=(x,z)=>{let b=1e9;const ax=Math.abs(x);for(const q of curveAt){const d=(q[0]-ax)**2+(q[1]-z)**2;if(d<b)b=d}return Math.sqrt(b)};
const G=new Float32Array(NN),Dep=new Float32Array(NN),BASE=-27.6;
for(let k=0;k<N[2];k++)for(let i=0;i<N[0];i++){const x=B0[0]+i*H,z=B0[2]+k*H,r=ridge(x,z);for(let j=0;j<N[1];j++){const g=at(i,j,k),y=B0[1]+j*H;
  let w=0,h=0,dm=1e3;for(let n=0;n<T.length;n++){const d=F[n][g];if(d<dm)dm=d}if(dm>9&&r>11){G[g]=5;Dep[g]=10;continue}
  for(let n=0;n<T.length;n++){const d=F[n][g];if(d>dm+5)continue;const e=Math.exp(-(d-dm)/(.7+.6*Math.min(4,Math.max(0,dm))));w+=e;h+=e*above(T[n],x,y,z)}h/=w;const dep=-h;Dep[g]=dep;
  const th=.22+.75*ss(0,2.2,dep)+1.0*ss(2,8,dep)+1.1*ss(8,17,dep),kk=1.4+4.2*ss(.9,7,dep);let f=1e3;for(let n=0;n<T.length;n++){const d=F[n][g]-th;if(d<f+kk)f=f>900?d:smin(f,d,kk)}
  const bk=ss(9,19,Math.abs(x)),body=r-(4.6+1.7*bk+(2.2-1.1*bk)*ss(-14,-24,y));f=smin(f,smax(body,(y+10.5-1.6*bk)*.9,3),3.2+1.4*bk);
  f=smax(f,h*.95,.7);f=smax(f,BASE-y,1.6);G[g]=f}}
lap('gum field');
/* surface nets */
function nets(G){const id=new Int32Array(NN).fill(-1),P=[],I=[];const c8=[];for(let a=0;a<8;a++)c8.push([a&1,(a>>1)&1,(a>>2)&1]);const ed=[];for(let a=0;a<8;a++)for(const b of [1,2,4])if(!(a&b))ed.push([a,a|b]);
 for(let k=0;k<N[2]-1;k++)for(let j=0;j<N[1]-1;j++)for(let i=0;i<N[0]-1;i++){const v=c8.map(c=>G[at(i+c[0],j+c[1],k+c[2])]);let s=0;for(let a=0;a<8;a++)if(v[a]<0)s|=1<<a;if(s===0||s===255)continue;let x=0,y=0,z=0,n=0;for(const [a,b] of ed)if((v[a]<0)!==(v[b]<0)){const t=v[a]/(v[a]-v[b]);x+=c8[a][0]+(c8[b][0]-c8[a][0])*t;y+=c8[a][1]+(c8[b][1]-c8[a][1])*t;z+=c8[a][2]+(c8[b][2]-c8[a][2])*t;n++}id[at(i,j,k)]=P.length/3;P.push(B0[0]+(i+x/n)*H,B0[1]+(j+y/n)*H,B0[2]+(k+z/n)*H)}
 const quad=(a,b,c,d,f)=>{if(a<0||b<0||c<0||d<0)return;f?I.push(a,b,c,a,c,d):I.push(a,c,b,a,d,c)};
 for(let k=1;k<N[2]-1;k++)for(let j=1;j<N[1]-1;j++)for(let i=1;i<N[0]-1;i++){const g=at(i,j,k),s=G[g]<0;if(s!==G[g+1]<0)quad(id[at(i,j-1,k-1)],id[at(i,j,k-1)],id[g],id[at(i,j-1,k)],s);if(s!==G[g+N[0]]<0)quad(id[at(i-1,j,k-1)],id[at(i-1,j,k)],id[g],id[at(i,j,k-1)],s);if(s!==G[g+N[0]*N[1]]<0)quad(id[at(i-1,j-1,k)],id[at(i,j-1,k)],id[g],id[at(i-1,j,k)],s)}
 return [Float32Array.from(P),Uint32Array.from(I)]}
const tri=(A,x,y,z)=>{const a=(x-B0[0])/H,b=(y-B0[1])/H,c=(z-B0[2])/H,i=Math.min(N[0]-2,Math.max(0,a|0)),j=Math.min(N[1]-2,Math.max(0,b|0)),k=Math.min(N[2]-2,Math.max(0,c|0)),u=a-i,v=b-j,w=c-k,g=at(i,j,k),X=N[0],Y=N[0]*N[1];const l=(p,q,t)=>p+(q-p)*t;return l(l(l(A[g],A[g+1],u),l(A[g+X],A[g+X+1],u),v),l(l(A[g+Y],A[g+Y+1],u),l(A[g+X+Y],A[g+X+Y+1],u),v),w)};
let [gp,gi]=nets(G);{const e=.35;for(let pass=0;pass<2;pass++)for(let i=0;i<gp.length;i+=3){const x=gp[i],y=gp[i+1],z=gp[i+2],n=[tri(G,x+e,y,z)-tri(G,x-e,y,z),tri(G,x,y+e,z)-tri(G,x,y-e,z),tri(G,x,y,z+e)-tri(G,x,y,z-e)],l=Math.hypot(...n)||1,d=tri(G,x,y,z)*.8;gp[i]-=n[0]/l*d;gp[i+1]-=n[1]/l*d;gp[i+2]-=n[2]/l*d}}
{let V=0;for(let k=0;k<gi.length;k+=3){const a=3*gi[k],b=3*gi[k+1],c=3*gi[k+2];V+=gp[a]*(gp[b+1]*gp[c+2]-gp[b+2]*gp[c+1])-gp[a+1]*(gp[b]*gp[c+2]-gp[b+2]*gp[c])+gp[a+2]*(gp[b]*gp[c+1]-gp[b+1]*gp[c])}if(V<0)for(let k=0;k<gi.length;k+=3){const w=gi[k+1];gi[k+1]=gi[k+2];gi[k+2]=w}}
const raw=gi.length/3;{const [ni]=MeshoptSimplifier.simplify(gi,gp,3,42000*3,.004);const map=new Int32Array(gp.length/3).fill(-1),P=[],I=new Uint32Array(ni.length);for(let k=0;k<ni.length;k++){const v=ni[k];if(map[v]<0){map[v]=P.length/3;P.push(gp[3*v],gp[3*v+1],gp[3*v+2])}I[k]=map[v]}gp=Float32Array.from(P);gi=I}
const gn=new Float32Array(gp.length);{const e=.3;for(let i=0;i<gp.length;i+=3){const x=gp[i],y=gp[i+1],z=gp[i+2],n=[tri(G,x+e,y,z)-tri(G,x-e,y,z),tri(G,x,y+e,z)-tri(G,x,y-e,z),tri(G,x,y,z+e)-tri(G,x,y,z-e)],l=Math.hypot(...n)||1;gn[i]=n[0]/l;gn[i+1]=n[1]/l;gn[i+2]=n[2]/l}}
lap('gum '+raw+' -> '+gi.length/3);
/* ---- soft shading in the creases ---- */
const AllT=new Float32Array(NN).fill(1e3);for(const f of F)for(let g=0;g<NN;g++)if(f[g]<AllT[g])AllT[g]=f[g];const All=new Float32Array(NN);for(let g=0;g<NN;g++)All[g]=Math.min(AllT[g],G[g]);
const dirs=[];for(let i=0;i<28;i++){const u=(i+.5)/28,r=Math.sqrt(u),a=i*2.39996;dirs.push([r*Math.cos(a),r*Math.sin(a),Math.sqrt(1-u)])}
const inside=(x,y,z)=>x>B0[0]+1&&y>B0[1]+1&&z>B0[2]+1&&x<B0[0]+H*(N[0]-2)&&y<B0[1]+H*(N[1]-2)&&z<B0[2]+H*(N[2]-2);
function ao(p,n,A,bias=.55,far=7){const o=new Float32Array(p.length/3);for(let i=0;i<o.length;i++){const P=[p[3*i],p[3*i+1],p[3*i+2]],Nn=[n[3*i],n[3*i+1],n[3*i+2]],s=Math.abs(Nn[1])<.9?[0,1,0]:[1,0,0];let tx=[s[1]*Nn[2]-s[2]*Nn[1],s[2]*Nn[0]-s[0]*Nn[2],s[0]*Nn[1]-s[1]*Nn[0]];const l=Math.hypot(...tx);tx=tx.map(v=>v/l);const ty=[Nn[1]*tx[2]-Nn[2]*tx[1],Nn[2]*tx[0]-Nn[0]*tx[2],Nn[0]*tx[1]-Nn[1]*tx[0]];let vis=0;
  for(const d of dirs){const D=[0,1,2].map(k=>tx[k]*d[0]+ty[k]*d[1]+Nn[k]*d[2]);let t=bias,hit=1;for(let q=0;q<16&&t<far;q++){const x=P[0]+Nn[0]*.25+D[0]*t,y=P[1]+Nn[1]*.25+D[1]*t,z=P[2]+Nn[2]*.25+D[2]*t;if(!inside(x,y,z))break;const e=tri(A,x,y,z);if(e<.06){hit=t/far;break}t+=Math.max(.25,e)}vis+=hit}o[i]=vis/dirs.length}return o}
for(const t of T){t.ao=ao(t.p,t.nrm,All);const root=ao(t.p,t.nrm,AllT);t.aoRoot=root}const gao=ao(gp,gn,All);lap('shading');
/* ---- measure ---- */
function cast(t,X,Y){let best=-1e9;const p=t.lp,I=t.i;for(let k=0;k<I.length;k+=3){const a=3*I[k],b=3*I[k+1],c=3*I[k+2],x1=p[a],y1=p[a+1],x2=p[b],y2=p[b+1],x3=p[c],y3=p[c+1];if((X<x1&&X<x2&&X<x3)||(X>x1&&X>x2&&X>x3)||(Y<y1&&Y<y2&&Y<y3)||(Y>y1&&Y>y2&&Y>y3))continue;const d=(y2-y3)*(x1-x3)+(x3-x2)*(y1-y3);if(Math.abs(d)<1e-12)continue;const u=((y2-y3)*(X-x3)+(x3-x2)*(Y-y3))/d,v=((y3-y1)*(X-x3)+(x1-x3)*(Y-y3))/d,w=1-u-v;if(u<-1e-6||v<-1e-6||w<-1e-6)continue;const z=u*p[a+2]+v*p[b+2]+w*p[c+2];if(z>best)best=z}return best}
for(const t of T){t.lp=new Float32Array(t.p.length);for(let i=0;i<t.p.length;i+=3)t.lp.set(local(t,t.p[i],t.p[i+1],t.p[i+2]),i);
 let top=-1e9,bot=1e9;for(let i=1;i<t.lp.length;i+=3){top=Math.max(top,t.lp[i]);bot=Math.min(bot,t.lp[i])}const E=[0,0,0];let m=0,ap=[0,0,0],am=0;for(let i=0;i<t.lp.length;i+=3){if(t.lp[i+1]>top-.35&&Math.abs(t.lp[i])<1.5){E[0]+=t.lp[i];E[1]+=t.lp[i+1];E[2]+=t.lp[i+2];m++}if(t.lp[i+1]<bot+.4){for(let k=0;k<3;k++)ap[k]+=t.lp[i+k];am++}}
 t.edge=E.map(v=>v/m);t.edge[1]=top;t.apex=ap.map(v=>v/am);t.apex[1]=bot;
 if(t.n<=2||t.n===6){const w=t.n===6?4.2:2.2,st=.2,X=[],Y=[];for(let x=-w;x<=w+1e-6;x+=st)X.push(+x.toFixed(3));for(let y=.8;y<=top-.2;y+=st)Y.push(+y.toFixed(3));const z=[];for(const y of Y)for(const x of X){const v=cast(t,x,y);z.push(v<-1e8?null:+v.toFixed(3))}t.face={x0:X[0],nx:X.length,y0:Y[0],ny:Y.length,st,z}}}
lap('measured');
// tissue right beside a tooth goes with it; further away it stays
const hold=near=>{const d=-Math.log(near+1e-9);return Math.exp(-((d/3.1)**2))};
/* ---- weights: how the gum follows the four incisors ---- */
const mv=[31,32,41,42].map(f=>T.findIndex(t=>t.fdi===f)),mol=[36,46].map(f=>T.findIndex(t=>t.fdi===f)),gw2=new Uint8Array(gp.length/3*2),gw=new Uint8Array(gp.length/3*4),gdep=new Float32Array(gp.length/3);
for(let i=0;i<gp.length/3;i++){const x=gp[3*i],y=gp[3*i+1],z=gp[3*i+2];const dep=tri(Dep,x,y,z);gdep[i]=dep;const e=F.map(f=>Math.exp(-Math.max(0,tri(f,x,y,z))/1.0)),s=e.reduce((a,b)=>a+b)+1e-9,near=Math.max(...e),fol=hold(near);mv.forEach((n,k)=>gw[4*i+k]=Math.round(255*e[n]/s*fol));mol.forEach((n,k)=>gw2[2*i+k]=Math.round(255*e[n]/s*fol))}
/* ---- how far the cheek side of the back teeth stands out where the wire passes ---- */
for(const t of T)if(t.n>=3&&t.n<=5){let b=-1e9;for(let i=0;i<t.p.length;i+=3){if(Math.abs(t.p[i+1]+3.7)>.9)continue;const d=[t.p[i]-t.cej[0],0,t.p[i+2]-t.cej[2]],o=dot(d,t.u),s=Math.abs(dot(d,t.m));if(s<1.4&&o>b)b=o}t.bulge=b}
/* ---- the cut face through the lower left central incisor ---- */
const follow=(x,y,z)=>{const dep=tri(Dep,x,y,z),e=F.map(f=>Math.exp(-Math.max(0,tri(f,x,y,z))/1.0)),s=e.reduce((a,b)=>a+b)+1e-9,near=Math.max(...e),fol=hold(near);return mv.map(n=>Math.round(255*e[n]/s*fol))};
const c31=T.find(t=>t.fdi===31),cp=world(c31,0,-(1.5+.24*(c31.lr-1.5)),0),cut={o:cp,u:c31.u,n:[c31.u[2],0,-c31.u[0]]};
{const h=.3,na=100,ny=104,a0=-17,y0=BASE-1,pt=(i,j)=>[cp[0]+cut.u[0]*(a0+i*h),y0+j*h,cp[2]+cut.u[2]*(a0+i*h)],V=[],P=[],I=[],id=new Map(),vert=(x,y,z)=>{const k=Math.round(x*2000)+','+Math.round(y*2000)+','+Math.round(z*2000);if(id.has(k))return id.get(k);id.set(k,P.length/3);P.push(x,y,z);return P.length/3-1};
 for(let j=0;j<=ny;j++)for(let i=0;i<=na;i++){const q=pt(i,j);V.push(tri(G,...q))}
 const W=na+1;for(let j=0;j<ny;j++)for(let i=0;i<na;i++){const c=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]],v=c.map(([a,b])=>V[b*W+a]);const poly=[];for(let k=0;k<4;k++){const l=(k+1)%4,A=pt(...c[k]),B=pt(...c[l]);if(v[k]<0)poly.push(vert(...A));if((v[k]<0)!==(v[l]<0)){const t=v[k]/(v[k]-v[l]);poly.push(vert(...A.map((q,e)=>q+(B[e]-q)*t)))}}for(let k=1;k+1<poly.length;k++)I.push(poly[0],poly[k],poly[k+1])}
 cut.p=Float32Array.from(P);cut.i=Uint32Array.from(I);const n=P.length/3;cut.w=new Uint8Array(n*4);cut.a=new Uint8Array(n*3);const f31=F[T.indexOf(c31)];for(let i=0;i<n;i++){const q=[P[3*i],P[3*i+1],P[3*i+2]];cut.w.set(follow(...q),4*i);cut.a[3*i]=Math.min(255,Math.max(0,-tri(G,...q)*40));cut.a[3*i+1]=Math.min(255,Math.max(0,tri(f31,...q)*60));cut.a[3*i+2]=Math.min(255,Math.max(0,tri(Dep,...q)*10))}}
lap('cut face '+cut.i.length/3);
/* ---- write ---- */
const chunks=[],hd={source:J.name,teeth:[],gum:null};let off=0;const put=a=>{const b=Buffer.from(a.buffer,a.byteOffset,a.byteLength),pad=(4-b.length%4)%4;const o=off;chunks.push(b,Buffer.alloc(pad));off+=b.length+pad;return o};
const Q=500,q16=p=>Int16Array.from(p,v=>Math.round(v*Q)),q8=n=>Int8Array.from(n,v=>Math.round(v*127)),ix=I=>Uint16Array.from(I);
const r3=v=>Array.isArray(v)?v.map(r3):typeof v==='number'?+v.toFixed(4):v;
for(const t of T){const c=t.p.length/3;if(c>65535)throw Error('too many');const cen=t.cej;const rel=Float32Array.from(t.lp);const ln=new Float32Array(t.nrm.length);for(let i=0;i<ln.length;i+=3){const n=[t.nrm[i],t.nrm[i+1],t.nrm[i+2]];ln[i]=dot(n,t.mes);ln[i+1]=dot(n,t.axis);ln[i+2]=dot(n,t.labial)}
 hd.teeth.push(r3({fdi:t.fdi,prim:!!t.prim,n:t.n,side:t.side,type:t.type,verts:c,tris:t.i.length/3,pos:put(q16(rel)),nrm:put(q8(ln)),cls:put(Uint8Array.from(t.c)),ao:put(Uint8Array.from(t.ao,v=>Math.round(v*255))),aor:put(Uint8Array.from(t.aoRoot,v=>Math.round(v*255))),idx:put(ix(t.i)),cej:t.cej,mes:t.mes,axis:t.axis,labial:t.labial,u:t.u,hc:t.hc,lr:t.lr,md:t.md,bl:t.bl,blc:t.blc,edge:t.edge,apex:t.apex,face:t.face||null,bulge:t.bulge??null,area:t.area,bfe:t.bracketFromEdge}))}
hd.gum={verts:gp.length/3,tris:gi.length/3,pos:put(q16(gp)),nrm:put(q8(gn)),ao:put(Uint8Array.from(gao,v=>Math.round(v*255))),dep:put(Uint8Array.from(gdep,v=>Math.round(Math.min(1,Math.max(0,v/24))*255))),w:put(gw),w2:put(gw2),idx:put(gp.length/3>65535?gi:ix(gi)),big:gp.length/3>65535};
if(!process.env.NOCUT)hd.cut={o:r3(cut.o),u:r3(cut.u),n:r3(cut.n),verts:cut.p.length/3,tris:cut.i.length/3,pos:put(q16(cut.p)),w:put(cut.w),a:put(cut.a),idx:put(ix(cut.i))};
hd.q=Q;fs.writeFileSync(out,JSON.stringify({hd,b64:Buffer.concat(chunks).toString('base64')}));lap('written '+(fs.statSync(out).size/1e6).toFixed(2)+' MB');
for(const t of T.filter(t=>t.side>0))console.log(t.fdi,'tris',t.i.length/3,'err',t.err.toFixed(4),'edge',t.edge.map(v=>v.toFixed(2)).join(),'apex',t.apex.map(v=>v.toFixed(2)).join());
