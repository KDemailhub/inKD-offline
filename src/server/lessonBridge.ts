/**
 * Script added to the top of every lesson page. It runs INSIDE the sealed
 * lesson and is the only thing that talks to inKD:
 *
 *   inKD -> lesson: freeze, resume, prepare, snapshot, ping
 *   lesson -> inKD: hello, loaded, settled, snapshot, store, key, link, problem, pong
 *
 * It holds the lesson still while someone draws, photographs it for saved
 * drawings, and stands in for the browser storage a sealed page cannot have.
 * Nothing here is trusted by the app: LessonViewer checks every message.
 */
export const LESSON_BRIDGE = String.raw`(()=>{'use strict';
if(window.parent===window)return;
const host=window.parent,post=m=>{try{host.postMessage(Object.assign({inkdLesson:1},m),'*')}catch{}};
const st=window.setTimeout.bind(window),ct=window.clearTimeout.bind(window),si=window.setInterval.bind(window);
const raf=window.requestAnimationFrame.bind(window),caf=window.cancelAnimationFrame.bind(window),pnow=performance.now.bind(performance);
let frozen=false,frozenAt=0,lost=0,slow=false,ownKeys=false;

/* ---- saved settings: handed in by inKD, handed back when they change ---- */
let saved={};try{saved=JSON.parse(window.name||'{}').store||{}}catch{}
try{window.name=''}catch{}
const storage=(data,save)=>{const m=new Map(Object.entries(data).map(([k,v])=>[k,String(v)]));
  const api={getItem:k=>m.has(String(k))?m.get(String(k)):null,setItem:(k,v)=>{m.set(String(k),String(v));save(m)},removeItem:k=>{m.delete(String(k));save(m)},clear:()=>{m.clear();save(m)},key:i=>[...m.keys()][i]??null};
  return new Proxy(api,{get:(t,k)=>k==='length'?m.size:k in t?t[k]:m.get(k),set:(t,k,v)=>{t.setItem(k,v);return true},deleteProperty:(t,k)=>{t.removeItem(k);return true},has:(t,k)=>k in t||m.has(k),ownKeys:()=>[...m.keys()],getOwnPropertyDescriptor:(t,k)=>m.has(k)?{value:m.get(k),enumerable:true,configurable:true,writable:true}:undefined})};
let saveTimer=0;
const local=storage(saved,m=>{ct(saveTimer);saveTimer=st(()=>post({type:'store',store:Object.fromEntries(m)}),150)}),session=storage({},()=>{});
try{Object.defineProperty(window,'localStorage',{configurable:true,get:()=>local});Object.defineProperty(window,'sessionStorage',{configurable:true,get:()=>session})}catch{}

/* ---- time: stands still while frozen, with no jump afterwards ---- */
const now=()=>(frozen?frozenAt:pnow())-lost;
try{performance.now=now}catch{}
const frames=new Map();let n=0;
const run=id=>{const f=frames.get(id);if(!f)return;f.raf=0;if(frozen)return;frames.delete(id);f.cb.call(window,now())};
/* While it prepares out of sight a lesson draws a few times a second only. */
const draw=id=>slow?(st(()=>{const f=frames.get(id);if(f&&f.raf===-1)f.raf=frozen?0:raf(()=>run(id))},200),-1):raf(()=>run(id));
window.requestAnimationFrame=cb=>{const id=++n,f={cb,raf:0};frames.set(id,f);if(!frozen)f.raf=draw(id);return id};
window.cancelAnimationFrame=id=>{const f=frames.get(id);if(f&&f.raf>0)caf(f.raf);frames.delete(id)};
const held=new Map();
window.setTimeout=(fn,ms,...a)=>{if(typeof fn!=='function')return st(fn,ms);const id=st(()=>{if(frozen)held.set(id,()=>fn.apply(window,a));else fn.apply(window,a)},ms);return id};
window.clearTimeout=id=>{held.delete(id);ct(id)};
window.setInterval=(fn,ms,...a)=>typeof fn!=='function'?si(fn,ms):si(()=>{if(!frozen)fn.apply(window,a)},ms);

/* ---- the one network door the page policy cannot close ---- */
for(const k of ['RTCPeerConnection','webkitRTCPeerConnection','RTCDataChannel'])try{Object.defineProperty(window,k,{value:undefined,configurable:false,writable:false})}catch{}

/* ---- pictures and 3D must stay readable for snapshots ---- */
const gc=HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext=function(kind,opts){return /webgl/.test(String(kind))?gc.call(this,kind,Object.assign({},opts,{preserveDrawingBuffer:true})):gc.apply(this,arguments)};
for(const P of [HTMLImageElement.prototype,HTMLMediaElement.prototype]){const d=Object.getOwnPropertyDescriptor(P,'src');if(d&&d.set)Object.defineProperty(P,'src',{...d,set(v){if(this.crossOrigin===null)this.crossOrigin='anonymous';d.set.call(this,v)}})}

/* ---- freeze and resume ---- */
let pausedAnims=[],pausedMedia=[];
function freeze(){if(frozen)return;frozenAt=pnow();frozen=true;
  pausedAnims=(document.getAnimations?document.getAnimations():[]).filter(a=>a.playState==='running');pausedAnims.forEach(a=>{try{a.pause()}catch{}});
  pausedMedia=[...document.querySelectorAll('video,audio')].filter(m=>!m.paused);pausedMedia.forEach(m=>m.pause())}
function resume(){slow=false;calmRun++;if(!frozen)return;lost+=pnow()-frozenAt;frozen=false;
  pausedAnims.forEach(a=>{try{a.play()}catch{}});pausedMedia.forEach(m=>{const p=m.play();if(p)p.catch(()=>{})});pausedAnims=[];pausedMedia=[];
  const late=[...held.values()];held.clear();late.forEach(f=>st(f,0));
  for(const [id,f] of frames)if(!f.raf)f.raf=raf(()=>run(id))}
/* Prepare: load and work everything out, then hold still. Finished means that
   nothing new was fetched and the page was not busy for a while. */
let calmRun=0;
function prepare(){if(frozen)return;slow=true;const mine=++calmRun,since=pnow();let last=pnow(),calm=0,had=0;
  const look=()=>{if(mine!==calmRun||frozen)return;const t=pnow(),late=t-last-100;last=t;
    const got=performance.getEntriesByType('resource').length,busy=late>40||got!==had||document.readyState!=='complete';had=got;calm=busy?0:calm+1;
    if(calm>=14||t-since>20000){slow=false;freeze();post({type:'waiting',after:Math.round(t-since)})}else st(look,100)};
  st(look,100)}
for(const t of ['pointerdown','pointermove','pointerup','mousedown','mousemove','mouseup','click','dblclick','contextmenu','wheel','touchstart','touchmove','touchend','keydown','keyup','keypress','beforeinput'])
  window.addEventListener(t,e=>{if(!frozen)return;e.stopImmediatePropagation();if(e.cancelable)e.preventDefault()},{capture:true,passive:false});

/* ---- picture of the page: its own 3D canvas plus labels and panels ---- */
const dataUrl=b=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(b)});
const files=new Map();
const inline=u=>{if(/^data:/.test(u))return Promise.resolve(u);if(!files.has(u))files.set(u,fetch(u).then(r=>r.ok?r.blob():Promise.reject()).then(dataUrl).catch(()=>''));return files.get(u)};
async function cssWithFiles(text,base){const urls=[...new Set([...text.matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/g)].map(m=>m[2]))].filter(u=>u&&!/^(data:|#)/.test(u));
  for(const u of urls){let abs;try{abs=new URL(u,base).href}catch{continue}text=text.split(u).join(await inline(abs))}return text}
async function allCss(){let out='';for(const s of [...document.styleSheets,...(document.adoptedStyleSheets||[])]){if(s.disabled)continue;let t='';
  try{t=[...s.cssRules].map(r=>r.cssText).join('\n')}catch{try{t=await(await fetch(s.href)).text()}catch{}}
  if(s.media&&s.media.mediaText)t='@media '+s.media.mediaText+'{'+t+'}';out+=await cssWithFiles(t,s.href||document.baseURI)+'\n'}return out}
const KEEP=['display','position','left','top','right','bottom','z-index','margin','transform','opacity','filter','border-radius','object-fit','flex','grid-area','align-self','justify-self','visibility'];
const stillFor=(el,src)=>{const i=document.createElement('img'),c=getComputedStyle(el);for(const p of KEEP)i.style.setProperty(p,c.getPropertyValue(p));i.style.width=el.offsetWidth+'px';i.style.height=el.offsetHeight+'px';i.setAttribute('src',src);return i};
async function pagePicture(W,H){
  const root=document.documentElement,copy=root.cloneNode(true),a=[root,...root.querySelectorAll('*')],b=[copy,...copy.querySelectorAll('*')],drop=[],swap=[];
  for(let i=0;i<a.length;i++){const o=a[i],c=b[i],t=o.tagName;
    if(/^(SCRIPT|NOSCRIPT|IFRAME|OBJECT|EMBED|STYLE|LINK|META|TITLE|TEMPLATE)$/i.test(t)){drop.push(c);continue}
    for(const at of [...c.attributes])if(!/^[A-Za-z_][\w:.-]*$/.test(at.name)||/^on/i.test(at.name))c.removeAttribute(at.name);
    if(t==='CANVAS'){let u='';try{u=o.toDataURL()}catch{}if(u.length>30)swap.push([c,stillFor(o,u)])}
    else if(t==='VIDEO'){try{const v=document.createElement('canvas');v.width=o.videoWidth;v.height=o.videoHeight;v.getContext('2d').drawImage(o,0,0);swap.push([c,stillFor(o,v.toDataURL())])}catch{}}
    else if(t==='IMG'){c.removeAttribute('srcset');c.removeAttribute('loading');c.setAttribute('src',await inline(o.currentSrc||o.src))}
    else if(t==='INPUT'){if(o.type!=='file'&&o.type!=='password')c.setAttribute('value',o.value);o.checked?c.setAttribute('checked',''):c.removeAttribute('checked')}
    else if(t==='TEXTAREA')c.textContent=o.value;
    else if(t==='OPTION')o.selected?c.setAttribute('selected',''):c.removeAttribute('selected');
    if((o.scrollTop||o.scrollLeft)&&o!==root)for(const k of c.children)k.style.transform='translate('+-o.scrollLeft+'px,'+-o.scrollTop+'px) '+(k.style.transform||'')}
  drop.forEach(x=>x.remove());swap.forEach(([x,y])=>x.replaceWith(y));
  const bg=getComputedStyle(document.body).backgroundColor,rbg=getComputedStyle(root).backgroundColor,clear=/^(transparent|rgba\(0, 0, 0, 0\))$/;
  const NS='http://www.w3.org/2000/svg',svg=document.createElementNS(NS,'svg');
  for(const at of [...copy.attributes])if(at.name!=='xmlns'&&at.name!=='style')try{svg.setAttribute(at.name,at.value)}catch{}
  svg.setAttribute('width',W);svg.setAttribute('height',H);svg.setAttribute('viewBox','0 0 '+W+' '+H);svg.setAttribute('style',(root.getAttribute('style')||'')+';font-size:'+getComputedStyle(root).fontSize+';background:'+(clear.test(rbg)?bg:rbg));
  const css=document.createElementNS(NS,'style');css.textContent=await allCss()+'\n*,*::before,*::after{animation:none!important;transition:none!important}';
  const fo=document.createElementNS(NS,'foreignObject');fo.setAttribute('width',W);fo.setAttribute('height',H);fo.append(copy);svg.append(css,fo);
  const xml=new XMLSerializer().serializeToString(svg).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'');
  const img=new Image();img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(xml);await img.decode();return img}
async function snapshot(){
  const W=Math.max(1,innerWidth),H=Math.max(1,innerHeight),k=Math.min(2,devicePixelRatio||1),out=document.createElement('canvas');out.width=Math.round(W*k);out.height=Math.round(H*k);
  const c=gc.call(out,'2d');c.scale(k,k);let whole=true;
  try{c.drawImage(await pagePicture(W,H),0,0,W,H);c.getImageData(0,0,1,1)}
  catch(e){whole=false;c.fillStyle=getComputedStyle(document.body).backgroundColor;c.fillRect(0,0,W,H);
    for(const v of document.querySelectorAll('canvas')){const r=v.getBoundingClientRect();try{c.drawImage(v,r.left,r.top,r.width,r.height)}catch{}}}
  return{whole,blob:await new Promise(ok=>out.toBlob(ok,'image/png'))}}

window.addEventListener('message',async e=>{const d=e.data;if(e.source!==host||!d||d.inkdHost!==1)return;e.stopImmediatePropagation();
  if(d.type==='ping')post({type:'pong'});
  else if(d.type==='freeze')freeze();
  else if(d.type==='resume')resume();
  else if(d.type==='prepare')prepare();
  else if(d.type==='snapshot'){let r={whole:false,blob:null};try{r=await snapshot()}catch{}post({type:'snapshot',id:d.id,whole:r.whole,blob:r.blob})}});

/* ---- keys and links the lesson does not use itself ---- */
window.addEventListener('keydown',e=>{if(e.repeat||e.ctrlKey||e.metaKey||e.altKey)return;const t=e.target;if(t&&(t.isContentEditable||/^(TEXTAREA|SELECT)$/.test(t.tagName)||(t.tagName==='INPUT'&&!/^(range|checkbox|radio|button)$/.test(t.type))))return;
  const el=t&&t.closest?t.closest('button,a,summary,input,[role=button],[role=slider],[tabindex]'):null;
  /* A clicker works with the lesson in hand too; keys the lesson uses itself stay with it. */
  const turn=/^Page(Up|Down)$/.test(e.key)||(/^(Arrow(Left|Right|Up|Down)|Enter| )$/.test(e.key)&&!el&&!ownKeys&&!window.onkeydown&&!document.onkeydown);
  if(turn||e.key==='Escape'||e.key==='d'||e.key==='D')st(()=>{if(!e.defaultPrevented)post({type:'key',key:e.key,shift:e.shiftKey})},0)});
const ael=EventTarget.prototype.addEventListener;
EventTarget.prototype.addEventListener=function(type,...rest){if(type==='keydown'||type==='keyup')if(!this||this===window||this===document||this===document.body||this===document.documentElement)ownKeys=true;return ael.call(this||window,type,...rest)};
const web=u=>{try{const x=new URL(u,document.baseURI);return/^https?:$/.test(x.protocol)&&x.origin!==new URL(location.href).origin?x.href:''}catch{return''}};
window.addEventListener('click',e=>{const a=e.target&&e.target.closest&&e.target.closest('a[href]');const u=a&&web(a.href);if(u&&!e.defaultPrevented){e.preventDefault();post({type:'link',url:u})}});
window.open=u=>{const x=web(u);if(x)post({type:'link',url:x});return null};

/* ---- progress ---- */
/* (These are the bridge's own.) */
window.addEventListener('error',e=>{if(e.message)post({type:'problem',message:String(e.message).slice(0,200)})});
window.addEventListener('unhandledrejection',e=>post({type:'problem',message:String(e.reason&&e.reason.message||e.reason).slice(0,200)}));
post({type:'hello'});
window.addEventListener('load',()=>{post({type:'loaded'});let tries=0;const look=()=>{const c=[...document.querySelectorAll('canvas')].some(v=>v.width>1&&v.offsetWidth>1);if(c||++tries>20)st(()=>post({type:'settled'}),900);else st(look,250)};look()});
})();`;
