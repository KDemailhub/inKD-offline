import fs from 'fs';const a=fs.readFileSync('src/page.html','utf8'),css=a.slice(a.indexOf('<style>'),a.indexOf('</style>'));
const extra=`
#wire{display:grid;grid-template-columns:repeat(3,1fr)}#wire button,#owire button{padding:6px 4px;font-size:14px;line-height:1.2}#owire{display:grid;grid-template-columns:repeat(3,1fr)}#drive{display:grid;grid-template-columns:repeat(6,1fr)}#drive button{grid-column:span 2;padding-left:2px;padding-right:2px;font-size:14px}#drive button:nth-child(n+4){grid-column:span 3}#side{display:grid;grid-template-columns:1fr 1fr;margin-top:6px}#side button{font-size:14px}#side[hidden],#look[hidden]{display:none}.mhead{display:flex;align-items:center;gap:10px;margin-bottom:4px}.mhead h2{flex:1;margin:0!important}#look button{font-size:13px;min-height:28px!important;padding:2px 10px!important}#start{display:grid;grid-template-columns:1fr 1fr}#start button{font-size:14px;padding:7px 2px}#start button:only-child{grid-column:span 2}#panel{gap:12px}#panel h2{margin-bottom:6px}header>button,#views button{padding:7px 10px;font-size:15px}header{gap:7px}header h1{background:var(--card);border-radius:12px;padding:8px 12px;margin:0;font-size:16px}#panel #ph{margin:0;flex:1}#push>div{display:flex;align-items:baseline;gap:8px}
#push{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}#push b{font-size:26px;line-height:1.1;font-variant-numeric:tabular-nums}#push span{color:var(--dim)}#warn{display:none;margin:0;padding:10px 12px;border-radius:14px;background:color-mix(in srgb,var(--hot),transparent 84%);font-size:15px}#warn.on{display:block}
#nums h3{font-size:15px;margin:6px 0 0;font-weight:700}#nums h3:first-child{margin-top:0}#nums div{padding:0}#panel .seg button{min-height:34px;padding-top:5px;padding-bottom:5px}#hts[hidden]{display:none}
.arrow{stroke:var(--hot);stroke-width:4}.arrow.r{fill:none}.ah{fill:var(--hot)}.rest{fill:none;stroke:var(--sky);stroke-width:2;stroke-dasharray:3 7;stroke-linecap:round}.old{stroke:var(--sky);stroke-width:2;stroke-dasharray:2 7}.time .bar:after{display:none}
.time{grid-template-columns:auto 1fr 150px}
@media(max-width:1240px){header{gap:6px}header>button,#views button{padding:6px 9px;font-size:14px}}
@media(max-width:860px){header{right:10px;left:10px}}
`;
const body=`
<canvas id="c" aria-label="Lower jaw with a 2x4 appliance in 3D. Drag to turn, scroll to zoom."></canvas><svg id="over" aria-hidden="true"></svg>
<header><h1>Wire length</h1><div id="views"></div><button id="ba">Before and after</button><button id="two">Compare</button><button id="roots">See roots</button><button id="vals">Values</button><button id="hide">Hide panel</button><button id="full">Full screen</button></header>
<aside id="panel" class="card">
<section><h2>What is added</h2><div class="seg" id="drive"></div><div class="seg" id="side"></div></section>
<section><h2>Teeth before treatment</h2><div class="seg" id="start"></div></section>
<section><h2>Wire</h2><div class="seg" id="wire"></div></section>
<section id="cmpw" hidden><h2>Left picture: wire</h2><div class="seg" id="owire"></div></section>
<section><h2 id="eh"></h2><div class="seg" id="e"></div></section>
<section id="hts"><h2>Slot height from the biting edge</h2><div class="seg" id="height"></div></section>
<section><div id="push"><h2 id="ph">Push on each molar</h2><div></div></div><p id="warn"></p></section>
<section><div class="mhead"><h2 id="mh"></h2><div class="seg" id="look" hidden></div></div><div id="nums"></div></section>
<section class="row"><button id="ghost">Show start</button><button id="light">Light room</button></section>
</aside>
<footer id="foot" class="card"><div class="say"><button class="nav" id="prev" aria-label="Previous step">&#8249;</button><div aria-live="polite"><h2 id="st"></h2><p id="sc"></p></div><button class="nav" id="next" aria-label="Next step">&#8250;</button></div>
<div class="time"><button id="play">Play</button><div class="bar"><input type="range" id="time" min="0" max="1" step="0.005" aria-label="From tied in to finished moving"></div><output id="timeo"></output></div><div id="dots"></div></footer>
<dialog id="values"><button class="x">Close</button><div id="vbody"></div></dialog>
<script id="jaw" type="application/json">/*JAW*/</script><script id="moves" type="application/json">/*MOVES*/</script><script>/*CODE*/</script></body></html>
`;
fs.writeFileSync('src/page2.html',a.slice(0,a.indexOf('<style>')).replace('Lower 2x4: torque pilot','Lower 2x4: wire length')+css+extra+'</style></head><body>'+body.trimStart());
