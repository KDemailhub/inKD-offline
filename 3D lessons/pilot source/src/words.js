/* Words shown on screen. Numbers inside them come from the model, never typed in. */
const n1 = v => Math.abs(v).toFixed(1), n0 = v => Math.abs(v).toFixed(0);
export const STEPS = [
  { title: 'Same push, two kinds of wire', view: 'hero', set: { material: 'SS', size: '016' }, t: 0, say: () => 'A lower 2x4 in mixed dentition. The wire runs from molar to molar and is held only at the four incisors.' },
  { title: 'A round wire turns inside the slot', view: 'slot', set: { material: 'SS', size: '016' }, t: .22, play: 1, say: () => 'It can push the crown and level the bracket, but it cannot control torque. Watch the bracket turn around it.' },
  { title: 'The crown goes forward, the root tip goes back', view: 'cut', set: { material: 'SS', size: '016' }, t: .22, play: 1, say: ([a], r) => { const q = r(a); return q.turn < 1 ? 'The push acts at the bracket, well above the centre of resistance.' : `The push acts well above the centre of resistance, so the tooth tips ${n0(q.turn)}°. The root tip moves ${n1(q.apexF)} mm the other way.`; } },
  { title: 'The edge drops. It only looks like intrusion', view: 'cut', set: { material: 'SS', size: '016' }, t: 1, say: ([a], r) => { const q = r(a); return `The biting edge is ${n1(q.edgeUp)} mm lower, but the centre of resistance has not gone down. The bite opened by tipping, not by intruding.`; } },
  { title: 'A rectangular wire must turn before it holds', view: 'slot', set: { material: 'SS', size: '019x025' }, t: .22, play: 1, say: ([a], r) => { const q = r(a); return `This wire has about ${n0(a.play * 57.3)}° of free turn each way in the slot. ${q.held ? 'That is now used up, and the slot walls grip it.' : 'Until that is used up, it behaves like a round wire.'}`; } },
  { title: 'Fill the slot, and the twist holds the root', view: 'cut', set: { material: 'SS', size: '021x025', compare: true }, other: { material: 'SS', size: '016' }, t: .22, play: 1, say: ([a, b], r) => { const p = r(a), q = r(b); return p.turn < 1 ? 'The same push on both. Left, a round wire. Right, a rectangular wire that nearly fills the slot.' : `Same push. The round wire lets the incisor tip ${n0(p.turn)}°, the nearly full-size wire ${n0(q.turn)}°.`; } },
  { title: 'Size is not enough. The wire must also be stiff', view: 'cut', set: { material: 'SS', size: '021x025', compare: true }, other: { material: 'NiTi', size: '021x025' }, t: .22, play: 1, say: ([a, b], r) => { const p = r(a), q = r(b); return p.turn < 1 ? 'Same size, same slot, same push. Only the material differs.' : `Same size, different material. NiTi lets it tip ${n0(p.turn)}°, steel ${n0(q.turn)}°. Over a long span to the molar, a soft wire twists instead of holding.`; } },
  { title: 'Level brackets, uneven edges', view: 'front', set: { material: 'SS', size: '016', dev: -12 }, t: 0, play: .22, say: ([a], r, e, S, sm) => { const s = sm(a), E = a.su.teeth.map((t, i) => t.c[1] + s.st[i].y + t.edge[1] * Math.cos(s.st[i].a) - t.edge[0] * Math.sin(s.st[i].a)), d = Math.max(...E) - Math.min(...E); return S.t < .1 ? 'The lower right lateral started 12° more upright than the others. Its edge was level; its bracket was not.' : `The wire has levelled the brackets, so the upright tooth now sits with its edge ${n1(d)} mm lower. Correct the torque, not the bracket height.`; } },
  { title: 'Your turn', view: 'cut', set: { material: 'TMA', size: '017x025' }, t: .22, play: 1, say: ([a], r) => { const q = r(a); return `Change the wire, the slot or the push and watch what happens to the root. Now: ${q.kind.toLowerCase()}, ${n0(q.turn)}°.`; } },
];
const row = (a, b, c, k) => `<tr><td>${a}</td><td>${b}</td><td><i class="k ${k}">${{ m: 'Measured', t: 'Textbook', a: 'Assumed', c: 'Calculated' }[k]}</i> ${c}</td></tr>`;
export const VALUES = `
<h2>Values used, for you to check</h2>
<p>This is a teaching model. It shows the direction and the relative size of what happens. It does not predict forces or timing for a patient.</p>
<table><thead><tr><th>Value</th><th>Used here</th><th>Where it comes from</th></tr></thead><tbody>
${row('Stiffness of steel, TMA, NiTi', '185, 70, 40 GPa', 'The figures in your growth model. NiTi is treated as a simple spring; its flat plateau is not modelled. In one bench test steel gave 2.5 to 3 times the torque of NiTi at large twists, less than the 4.6 times implied here, so NiTi may be shown a little too soft. Archambault 2010, doi 10.2319/102809-604.1.', 't')}
${row('Free turn of the wire in the slot', 'From slot size, wire size and rounded wire edges (0.0036 inch)', 'Same formula as your growth model. In measured brackets, play in a 0.022 slot ran from 18° (0.018 × 0.025) to 6° (0.021 × 0.025), more than the formula gives. Archambault 2010, doi 10.2319/080508-352.1.', 'c')}
${row('Centre of resistance', '24% of the root inside bone, measured from the bone edge', 'Tanne 1988, as used in your growth model.', 'm')}
${row('Bone edge below the neck of the tooth', '1.5 mm', 'Average for a young patient.', 'a')}
${row('How easily a tooth turns compared with sliding', '0.10 × root length squared', 'Fitted to Tanne 1988 in your growth model.', 'c')}
${row('Bracket torque, lower incisors', 'MBT −6°, Roth −1°', 'Maker prescriptions.', 't')}
${row('Slot height from the biting edge', '3.5 mm', 'Your growth model.', 't')}
${row('Middle of the slot to the tooth surface', '1.45 mm', 'Typical lower incisor bracket.', 'a')}
${row('Forward push', '30 g a tooth unless you change it', 'Your growth model: about 120 g for the four incisors, from a stop ahead of the tube or a sleeve longer than the span. Two wires are compared when the crowns have been pushed the same distance.', 'a')}
${row('Starting lean of the incisors', '14° from upright to the bite plane', 'Textbook average.', 't')}
</tbody></table>
<h3>Left out on purpose</h3>
<ul><li>Time. The bar shows how far the crowns were pushed, not weeks.</li><li>Friction, binding, bracket slot oversize and ligature force.</li><li>Movement of the molars, and the side-to-side tip of the incisors.</li><li>Lips, tongue and bite forces, and how bone and gum respond. The bone in the cut view is a drawing of average layers.</li><li>The permanent teeth waiting under the primary molars.</li></ul>
<h3>Teeth</h3><p id="src">Stand-in teeth from your own Dentofacial growth model. They will be replaced by scanned teeth.</p>`;
