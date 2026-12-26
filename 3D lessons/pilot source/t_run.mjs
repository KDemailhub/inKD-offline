import fs from 'fs';import * as M from './src/mech.js';import {setup,reading} from './src/geom.js';
const jaw=JSON.parse(fs.readFileSync('out/jaw.json')).hd,f=(v,d=2)=>v.toFixed(d).padStart(7);
const go=(o)=>{const s=setup(jaw,o),t=performance.now(),r=M.run({...s,...o});r.ms=performance.now()-t;r.s=s;return r};
const s=setup(jaw,{});for(const t of s.teeth)console.log(t.fdi,'long axis',f(t.long*M.R2D,1),'face lean',f(t.lean*M.R2D,1),'slot vs flat',f(t.slotAngle*M.R2D,1),'slot from CRes',t.s.map(v=>f(v)).join(),'edge',t.edge.map(v=>f(v)).join(),'height',f(t.c[1]+t.s[1]));
const p=s.path(s.tubes,s.teeth.map(t=>[t.c[0]+t.u[0]*t.s[0],t.c[2]+t.u[1]*t.s[0]]));console.log('nodes',p.pts.length,'tubes',s.tb.map(t=>t.b.slot.map(v=>v.toFixed(1))).join(' | '));
let L=0;for(let i=1;i<=p.held[1];i++)L+=Math.hypot(p.pts[i].x-p.pts[i-1].x,p.pts[i].z-p.pts[i-1].z);console.log('wire, tube to lateral',f(L));
console.log('wire             turn31  turn32  edgeF  edgeUp  apexF  cresF  cresUp | couple  V(g) | levelled: turn31 edgeUp | molar N, Nmm  ms steps worst');
for(const [mat,size] of [['NiTi','014'],['NiTi','016'],['SS','016'],['SS','018'],['NiTi','016x022'],['NiTi','019x025'],['TMA','017x025'],['TMA','019x025'],['SS','016x022'],['SS','017x025'],['SS','019x025'],['SS','021x025']]){
 const o={material:mat,size,slot:.022,force_g:30,presc:'MBT',maxPush:3},r=go(o),e=r.log.at(-1),a=reading(r.teeth[2],e.st[2]),b=reading(r.teeth[3],e.st[3]),lv=r.log.filter(l=>l.phase===1).at(-1),l1=reading(r.teeth[2],lv.st[2]);
 console.log((mat+' '+size).padEnd(14),f(a.turn),f(b.turn),f(a.edgeF),f(a.edgeUp),f(a.apexF),f(a.cresF),f(a.cresUp),'|',f(e.st[2].M),f(e.st[2].V/M.G,1),'|',f(l1.turn),f(l1.edgeUp),'|',e.molar.map(m=>m.map(v=>f(v)).join('')).join(' '),f(r.ms,0),r.log.length,r.worst.toExponential(1),'D',f(e.D))}
