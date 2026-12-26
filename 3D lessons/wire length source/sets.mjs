const L=[];const add=(drive,shape,wires,extras,starts,h=[3.5])=>{for(const w of wires)for(const e of extras)for(const s of starts)for(const k of h){const [m,z]=[{N:'NiTi',T:'TMA',S:'SS'}[w[0]],w.slice(1)];L.push({drive,shape,material:m,size:z,start:s,height:k,...(drive==='chain'?{force:e}:{extra:e}),e})}};
const W9=['N014','N016','N018','N016x022','N017x025','T016x022','T017x025','S016','S016x022'];
add('sleeve','flat',W9,[1,2,3],['level','upright','crowded','molar']);add('sleeve','flat',W9,[2],['level'],[2.5,4.5]);
add('coil','flat',['N016','N018','N016x022','T016x022','S016','S018','S016x022'],[2,4],['level']);add('coil','flat',['N016'],[2,4],['crowded']);
add('chain','flat',['N016','N016x022','T016x022','S016','S018','S016x022'],[100,200],['spaced']);
add('sleeve','utility',['N016x022','T016x022','T017x025','S016x022'],[1,2],['level','upright']);
// intrusion bend: degrees of tip-back in front of the tube, stops at 1.5 mm of intrusion
for(const w of ['T016x022','T017x025','S016x022'])for(const e of [10,20])for(const s of ['deep','upright'])L.push({drive:'sleeve',shape:'utility',material:w[0]==='T'?'TMA':'SS',size:w.slice(1),start:s,height:3.5,extra:0,tip:e,down:1.5,e});
// one-sided: only the left carries the sleeve, coil or chain
const one=(...a)=>{const n=L.length;add(...a);for(const o of L.slice(n))o.one=1};
one('sleeve','flat',['N014','N016','N018','N016x022'],[1,2],['level','molar1']);one('sleeve','flat',['N014','N016','N018'],[1,2],['lateral1']);
one('coil','flat',['N016','T016x022','S016','S018','S016x022'],[2,4],['level']);
one('chain','flat',['N016x022','T016x022','S016','S018','S016x022'],[100,200],['spaced']);
export const SETS=L;export const id=o=>[o.tip?'intrude':o.shape==='utility'?'utility':o.drive,o.start,o.material+o.size,o.e,o.height].join('|')+(o.one?'|L':'');
