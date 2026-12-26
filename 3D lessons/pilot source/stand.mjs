// Stand-in teeth: the user's own tooth library, placed in a lower arch.
// Output frame: x = patient's left, y = up (occlusal), z = forward, mm. Same shape as a real-scan adapter must return.
import fs from 'fs';
const ss=(a,b,v)=>{const t=Math.min(1,Math.max(0,(v-a)/(b-a)));return t*t*(3-2*t)};
export function load(dir){
 const idx=JSON.parse(fs.readFileSync(dir+'/data/teeth.json')),buf=Buffer.from(JSON.parse(fs.readFileSync(dir+'/data/teeth-mesh.json','utf8')).b64,'base64');
 const ab=buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.length),sim=JSON.parse(fs.readFileSync(dir+'/data/sim/teeth.json')).teeth;
 const curve=x=>.03075*x*x+5.17e-5*x**4,dcurve=x=>.0615*x+2.068e-4*x**3;
 const T=[];let s=0;const xs=[[0,0]];for(let x=0;x<40;x+=.02){s+=Math.hypot(.02,curve(x+.02)-curve(x));xs.push([s,x+.02])}
 const xAt=v=>{let i=xs.findIndex(e=>e[0]>=v);return xs[i][1]};
 // sizes along the arch, contact to contact
 // mixed dentition, about 8 to 9 years: permanent incisors and first molars, primary canine and molars between them
 const md=[0,5.1,5.6,5.2,7.75,9.9,11];let run=0;const pos=[];for(let n=1;n<=6;n++){pos[n]=run+md[n]/2;run+=md[n]-.05}
 const tq=[0,14,14,5,-1,-4,-12],tip=[0,0,1,2,1,1,3],top=[0,0,0,-.5,-.75,-.7,-.35];
 for(const side of [1,-1])for(let n=1;n<=6;n++){
  const prim=n>=3&&n<=5,k=(prim?'dL':'pL')+n,sh=idx.shapes[k],q=new Int16Array(ab,sh.pos,sh.verts*3),cls=new Uint8Array(ab,sh.cls,sh.verts),id=sh.idx32?new Uint32Array(ab,sh.idx,sh.tris*3):new Uint16Array(ab,sh.idx,sh.tris*3);
  const P=new Float64Array(q.length);for(let i=0;i<q.length;i++)P[i]=q[i]*idx.scale;
  const fdi=(prim?(side>0?70:80):(side>0?30:40))+n,row=sim.find(r=>r.fdi===fdi);
  const x=xAt(pos[n]),sl=dcurve(x),L=Math.hypot(1,sl);
  // facial direction (outward) and mesial direction in the horizontal plane
  const f=[side*sl/L,0,1/L],m=[-side/L,0,sl/L];
  const a=tq[n]*Math.PI/180,b=tip[n]*Math.PI/180;
  // local (X mesial, Y crown, Z facial): torque about X (crown to facial +), tip about Z (crown to mesial +)
  const loc=(X,Y,Z)=>{const X1=X*Math.cos(b)+Y*Math.sin(b),Y1=-X*Math.sin(b)+Y*Math.cos(b);const Y2=Y1*Math.cos(a)-Z*Math.sin(a),Z2=Z*Math.cos(a)+Y1*Math.sin(a);return [X1,Y2,Z2]};
  const J=(X,Y,Z)=>{const l=loc(X,Y,Z);return [l[0]*m[0]+l[2]*f[0],l[1],l[0]*m[2]+l[2]*f[2]]};
  const p=new Float64Array(P.length);let ymax=-1e9;for(let i=0;i<P.length;i+=3){const v=J(P[i],P[i+1],P[i+2]);p.set(v,i);if(v[1]>ymax)ymax=v[1]}
  // anchor: middle of the crown (bucco-lingually) sits on the arch line
  const mid=J(0,row.crown_mm*.6,.3),o=[side*x-mid[0],top[n]-ymax,-curve(x)-mid[2]];
  for(let i=0;i<p.length;i+=3){p[i]+=o[0];p[i+1]+=o[1];p[i+2]+=o[2]}
  // winding: J is a mirror for one side
  const det=m[0]*f[2]-m[2]*f[0];const I=Uint32Array.from(id);if(det<0)for(let t=0;t<I.length;t+=3){const w=I[t+1];I[t+1]=I[t+2];I[t+2]=w}
  // drop the pulp (inside, never seen)
  const keep=[];for(let t=0;t<I.length;t+=3)if(cls[I[t]]!==2&&cls[I[t+1]]!==2&&cls[I[t+2]]!==2)keep.push(I[t],I[t+1],I[t+2]);
  const add=(v)=>[v[0]+o[0],v[1]+o[1],v[2]+o[2]];
  const hc=row.crown_mm,cm=row.cej_curve_mesial_mm??3,cd=row.cej_curve_distal_mm??2;
  // enamel-root line height for a direction around the tooth (cos towards mesial)
  T.push({fdi,n,side,prim,pos:p,idx:Uint32Array.from(keep),cls,type:row.type,hc,lr:row.root_mm,md:row.md_mm,bl:row.bl_mm,blc:row.bl_cervix_mm,u:f,m,
   axis:(()=>{const v=J(0,1,0);return v})(),labial:J(0,0,1),mes:J(1,0,0),cej:add(J(0,0,0)),cm,cd,torque:tq[n],bracketFromEdge:row.bracket_from_edge_mm,area:row.root_area_mm2});
 }
 return {name:'stand-in',teeth:T,curve,dcurve};
}
