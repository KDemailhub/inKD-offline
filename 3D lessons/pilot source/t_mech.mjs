import * as M from './src/mech.js';let bad=0;const ck=(n,a,b,tol)=>{const ok=Math.abs(a-b)<=tol*Math.max(1e-9,Math.abs(b));if(!ok)bad++;console.log(ok?'ok ':'BAD',n,(+a).toPrecision(5),'expected',(+b).toPrecision(5))};
const {R2D}=M;
ck('play 019x025 in 022',M.play(.022,'019x025')*R2D,10.3,.02);ck('play 021x025',M.play(.022,'021x025')*R2D,3.3,.03);
// straight wire along x, held at both ends: known beam answers
const s=M.section('019x025'),E=185000,L=22,EI=E*s.Iv,GJ=E/2.6*s.J,line=(n)=>Array.from({length:n+1},(_,i)=>({x:L*i/n,z:0}));
{const K=M.wireStiffness(line(8),[0,8],[{x:1,z:0},{x:1,z:0}],E,s),k=(i,j)=>K[i*6+j];ck('12EI/L3',k(0,0),12*EI/L**3,1e-6);ck('4EI/L',k(2,2),4*EI/L,1e-6);ck('2EI/L',k(2,5),2*EI/L,1e-6);ck('GJ/L',k(1,1),GJ/L,1e-6);ck('coupled 6EI/L2',Math.abs(k(0,2)),6*EI/L**2,1e-6);
 // rigid tilt must cost nothing: w = -B*x
 for(const v of [[0,0,1,-L,0,1],[1,0,0,1,0,0],[0,1,0,0,1,0]]){let e=0;for(let i=0;i<6;i++){let r=0;for(let j=0;j<6;j++)r+=k(i,j)*v[j];e=Math.max(e,Math.abs(r))}ck('rigid motion free',e+1,1,1e-5)}}
{// quarter circle: torsion at one end becomes bending at the other; compare with Castigliano for a curved cantilever, end twist
 const R=12,n=60,pts=Array.from({length:n+1},(_,i)=>({x:R*Math.sin(i/n*Math.PI/2),z:-R*(1-Math.cos(i/n*Math.PI/2))}));const K=M.wireStiffness(pts,[0,n],[{x:1,z:0},{x:0,z:-1}],E,s);
 // free end 0 loaded by unit twist T, other end fixed: solve 3x3 for node 0
 const A=[0,1,2].map(i=>[0,1,2].map(j=>K[i*6+j])),b=[0,1,0];const inv=(A,b)=>{A=A.map((r,i)=>[...r,b[i]]);for(let c=0;c<3;c++){let p=c;for(let r=c;r<3;r++)if(Math.abs(A[r][c])>Math.abs(A[p][c]))p=r;[A[c],A[p]]=[A[p],A[c]];for(let r=0;r<3;r++)if(r!==c){const f=A[r][c]/A[c][c];for(let k=c;k<4;k++)A[r][k]-=f*A[c][k]}}return A.map((r,i)=>r[3]/r[i])};
 const q=inv(A,b);// moment T cos a (torsion), T sin a (bending): twist = R*pi/4*(1/GJ+1/EI)
 ck('curved wire twist',q[1],R*Math.PI/4*(1/GJ+1/EI),2e-3)}
console.log(bad?bad+' BAD':'all ok');
