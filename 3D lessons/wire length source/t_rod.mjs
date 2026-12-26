import {Model,qe,dot,len,sub} from './src/rod.js';let bad=0;const ok=(n,v,w,t)=>{const c=Math.abs(v-w)<=t*Math.abs(w)+1e-9;if(!c)bad++;console.log(c?'ok  ':'FAIL',n,v.toPrecision(5),'expected',(+w).toPrecision(5))};
const EI=100,GJ=80,L=30,mk=(n,E1=EI,E2=EI)=>{const m=new Model();for(let i=0;i<=n;i++)m.node([L*i/n,0,0],[1,0,0,0]);for(let i=0;i<n;i++)m.wire(i,i+1,L/n,[2e4,2e4,2e4,GJ,E1,E2],[0,0,0]);return m},all=[0,1,2,3,4,5].map(i=>[0,i]);
let m,t=performance.now();
m=mk(16);m.term([16],r=>-1e-4*r[0][1]);m.settle(all);ok('small tip load  PL3/3EI',m.r[16][1],1e-4*L**3/3/EI,.01);
m=mk(16);m.term([16],r=>-2*EI/L/L*r[0][1]);m.settle(all);ok('large bend, load 2EI/L2: height (elastica .4935 L)',m.r[16][1]/L,.4935,.01);ok('  and shortening (.1606 L)',1-m.r[16][0]/L,.1606,.02);
m=mk(16);m.term([16],(r,q)=>0);let q0;for(const e of m.el)e.k0=[0,0,Math.PI/2/L];q0=m.settle(all,400);console.log('     settled',JSON.stringify(q0));ok('wire formed to a quarter circle: end',m.r[16][0],L*2/Math.PI,.01);
m=mk(12);m.el.forEach(e=>e.k0=[.02,0,0]);m.settle(all);ok('set twist',2*Math.asin(m.q[12][1]),.02*L,.001);
// pinned strut: shorten the ends, thrust must sit at Euler
const strut=(a,C)=>{const m=mk(16);m.r.forEach((r,i)=>r[2]=.8*Math.sin(Math.PI*i/16));const e=m.el[0];m.el.forEach(e=>e.l=(L+a)/16);const fx=[[0,0],[0,1],[0,2],[0,3],[16,0],[16,1],[16,2],...C];const s=m.settle(fx,80);const h=1e-3,E=x=>{const k=mk(16);k.r=m.r.map(v=>v.slice());k.q=m.q.map(v=>v.slice());k.el.forEach(e=>e.l=(L+a)/16);k.r[16][0]+=x;k.settle(fx,80);return k.energy()};return {N:-(E(h)-E(-h))/2/h,s,mid:Math.max(...m.r.map(r=>Math.abs(r[2])))}};
const P=Math.PI**2*EI/L**2;let s=strut(.05,[]);ok('hinged strut just bowed: thrust = Euler',s.N,P,.02);s=strut(3,[]);ok('hinged strut, 3 mm too long: a bit above Euler (1+a/2 rule)',s.N,P*(1-.091*2)*(1+.091*.5)*1,.12);console.log('     bow',s.mid.toFixed(2),'mm; thin-arch guess',(2/Math.PI*Math.sqrt(3*L)).toFixed(2));
s=strut(.05,[[0,4],[0,5],[16,4],[16,5]]);ok('built-in strut: 4 x Euler',s.N,4*P,.04);console.log(bad?bad+' wrong':'all fine',(performance.now()-t).toFixed(0)+'ms');
