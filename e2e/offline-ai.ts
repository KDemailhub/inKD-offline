/**
 * Exercises every AI and document feature against a running local server.
 *   INKD_URL=... INKD_EMAIL=... INKD_CODE=... npx tsx e2e/offline-ai.ts <feature> [file]
 */
import fs from 'node:fs';
const BASE = process.env.INKD_URL!;
const [feature, file] = process.argv.slice(2);
const login: any = await (await fetch(`${BASE}/api/auth/access-code-login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: process.env.INKD_EMAIL, accessCode: process.env.INKD_CODE }) })).json();
const auth = { Authorization: `Bearer ${login.access_token}` };
const post = (path: string, body: unknown) => fetch(`${BASE}/api/${path}`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const started = Date.now();
const show = (v: unknown) => console.log(`[${feature}] ${((Date.now() - started) / 1000).toFixed(1)}s`, typeof v === 'string' ? v : JSON.stringify(v, null, 1));
const doc = fs.existsSync('e2e/sample.txt') ? fs.readFileSync('e2e/sample.txt', 'utf8') : '';

if (feature === 'content') show(await (await post('functions/generate-topic-content', { topicTitle: 'Peri-implantitis: early signs', courseTitle: 'Implant basics', mode: 'generate' })).json());
if (feature === 'module') show(await (await post('functions/generate-course', { mode: 'module', moduleName: 'Implant stability', fileName: 'guide.pdf', text: doc })).json());
if (feature === 'outline') show(await (await post('functions/generate-course', { mode: 'outline', fileName: 'guide.pdf', text: doc })).json());
if (feature === 'images') show(await (await post('functions/suggest-topic-images', { topicTitle: 'Osseointegration', courseTitle: 'Implant basics', mode: 'suggest' })).json());
if (feature === 'diagram') {
  const r: any = await (await post('functions/suggest-topic-images', { topicTitle: 'Stages of osseointegration', courseTitle: 'Implant basics', mode: file })).json();
  const url: string = r.imageUrl ?? r.image ?? r.generatedImage ?? '';
  if (url) fs.writeFileSync(`diagram-${file}.svg`, Buffer.from(url.split(',')[1], 'base64'));
  show(url ? `diagram-${file}.svg saved` : r);
}
if (feature === 'translate') for (const text of ['Place the implant at 35 Ncm, then wait 12 weeks before loading.', 'Do not prescribe amoxicillin if the patient is allergic to penicillin.', 'Bone loss of more than 2 mm in the first year is a warning sign.'])
  for (const target of ['fr', 'ru', 'hi']) show(((await (await post('local/translate', { text, target })).json()) as any).text);
if (feature === 'parse') {
  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync(file)], { type: file.endsWith('pdf') ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), file.split(/[\\/]/).pop());
  show(await (await fetch(`${BASE}/api/functions/parse-document`, { method: 'POST', headers: auth, body: form })).json());
}
if (feature === 'info') show(await (await fetch(`${BASE}/api/local/info`, { headers: auth })).json());
if (feature === 'ask') {
  const r = await post('functions/knowledge-query', { question: file });
  let text = '';
  for (const line of (await r.text()).split('\n')) {
    if (!line.startsWith('data: ') || line.includes('[DONE]')) continue;
    const p = JSON.parse(line.slice(6));
    text += p.choices?.[0]?.delta?.content ?? '';
    if (p.sources) text += `(sources: ${JSON.stringify(p.sources)})\n`;
  }
  show(text);
}
