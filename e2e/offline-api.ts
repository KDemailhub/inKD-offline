/**
 * End-to-end check of the local server through the app's own data client.
 *   INKD_URL=http://127.0.0.1:47615 npx tsx e2e/offline-api.ts
 * Run it only against an empty test data folder: it creates the owner account.
 */
const BASE = process.env.INKD_URL!;
const store = new Map<string, string>();
(globalThis as any).sessionStorage = (globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};
(globalThis as any).window = Object.assign(new EventTarget(), { location: { origin: BASE }, sessionStorage, localStorage });
const realFetch = globalThis.fetch;
globalThis.fetch = ((url: any, init: any) => realFetch(String(url).startsWith('/') ? BASE + url : url, init)) as any;

const { supabase: sb } = (await import('../src/integrations/supabase/client')) as any;
const fb = await import('../src/lib/firebase');

let passed = 0;
const failures: string[] = [];
async function check(name: string, fn: () => Promise<unknown>) {
  try {
    const r = await fn();
    if (r === false) throw new Error('returned false');
    passed++;
  } catch (e: any) {
    failures.push(`${name}: ${e?.message ?? JSON.stringify(e)}`);
  }
}
const ok = async (p: any) => {
  const { data, error } = await p;
  if (error) throw new Error(error.message ?? JSON.stringify(error));
  return data;
};
const same = (a: unknown, b: unknown) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
};
const ins = (t: string, v: any) => ok(sb.from(t).insert(v).select().single());
const users = (body: any) => ok(sb.functions.invoke('manage-users', { body }));

const OWNER = { displayName: 'Test Owner', email: 'owner@example.test', accessCode: 'owner-code-1' };
const status = () => realFetch(`${BASE}/api/local/status`).then((r) => r.json());

await check('first run needs setup', async () => same(await status(), { needsSetup: true }));
await check('setup rejects short code', async () => Boolean((await fb.createOwner({ ...OWNER, accessCode: '123' })).error));
await check('owner setup', async () => same((await fb.createOwner(OWNER)).error, null));
await check('setup cannot run twice', async () => {
  const r = await realFetch(`${BASE}/api/local/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...OWNER, email: 'x@example.test' }) });
  same(r.status, 409);
});
await check('no token is refused', async () => same((await realFetch(`${BASE}/api/db/courses`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"op":"select"}' })).status, 401));
await check('forged token is refused', async () => same((await realFetch(`${BASE}/api/auth/me`, { headers: { Authorization: 'Bearer inkd-ac.e30.AAAA' } })).status, 401));

const uid = fb.getStoredAccessSession()!.user.id;
const own = { user_id: uid, admin_name: 'inkd' };
let c: any, t1: any, t2: any, m1: any, m2: any;

await check('course', async () => { c = await ins('courses', { ...own, title: "Implants – O'Brien ñ हिन्दी", sort_order: 0 }); same(c.title, "Implants – O'Brien ñ हिन्दी"); });
await check('topics', async () => {
  t1 = await ins('topics', { ...own, course_id: c.id, title: 'Osseointegration', content: '<p>Osseointegration takes 12 weeks in the mandible.</p>', podcast_mode: true });
  t2 = await ins('topics', { ...own, course_id: c.id, title: 'Loading', content: '<p>Immediate loading needs 35 Ncm.</p>', sort_order: 1 });
  same(t1.podcast_mode, true);
});
await check('embedded select + filters', async () => {
  const rows = await ok(sb.from('topics').select('id,title').eq('course_id', c.id).in('id', [t1.id, t2.id]).ilike('title', '%load%').order('sort_order'));
  same(rows.map((r: any) => r.title), ['Loading']);
});
await check('count head', async () => same((await sb.from('topics').select('*', { count: 'exact', head: true }).eq('course_id', c.id)).count, 2));
await check('update / soft delete / restore', async () => {
  await ok(sb.from('topics').update({ is_deleted: true, deleted_at: new Date().toISOString() }).eq('id', t2.id));
  same((await ok(sb.from('topics').select('id').eq('course_id', c.id).eq('is_deleted', false))).length, 1);
  await ok(sb.from('topics').update({ is_deleted: false, deleted_at: null }).eq('id', t2.id));
});
await check('revision', () => ins('topic_revisions', { topic_id: t1.id, title: 'v1', content: 'old', saved_by: uid, admin_name: 'inkd' }));
await check('template json', async () => same((await ins('course_templates', { name: 'T', template_data: { topics: [{ a: 1 }] }, created_by: uid, admin_name: 'inkd' })).template_data, { topics: [{ a: 1 }] }));
await check('translation json arrays', async () => {
  const row = { topic_id: t1.id, language: 'fr', sentences: ['Une', 'Deux'], human_edited: [false, true], status: 'ready', admin_name: 'inkd' };
  await ok(sb.from('topic_script_translations').upsert(row, { onConflict: 'topic_id,language' }));
  await ok(sb.from('topic_script_translations').upsert({ ...row, sentences: ['Une', 'Trois'] }, { onConflict: 'topic_id,language' }));
  const rows = await ok(sb.from('topic_script_translations').select('*').eq('topic_id', t1.id));
  same([rows.length, rows[0].sentences, rows[0].human_edited], [1, ['Une', 'Trois'], [false, true]]);
});

const bytes = new Uint8Array(3_000_000).map((_, i) => i % 251);
const path1 = `inkd/${uid}/scan 1.png`;
let signed = '';
await check('upload', async () => { await ok(sb.storage.from('media').upload(path1, new Blob([bytes], { type: 'image/png' }), { contentType: 'image/png' })); });
await check('duplicate upload is 409', async () => same((await sb.storage.from('media').upload(path1, new Blob(['x']), { contentType: 'image/png' })).error.statusCode, 409));
await check('download identical', async () => { const b = await ok(sb.storage.from('media').download(path1)); same(Buffer.compare(Buffer.from(await b.arrayBuffer()), Buffer.from(bytes)), 0); });
await check('signed URL, ranges and revalidation', async () => {
  signed = (await ok(sb.storage.from('media').createSignedUrl(path1))).signedUrl;
  const full = await fetch(signed);
  same([full.status, full.headers.get('content-type'), full.headers.get('accept-ranges')], [200, 'image/png', 'bytes']);
  await full.arrayBuffer();
  const part = await fetch(signed, { headers: { Range: 'bytes=100-199' } });
  same([part.status, part.headers.get('content-range'), (await part.arrayBuffer()).byteLength], [206, 'bytes 100-199/3000000', 100]);
  // Node's fetch adds Cache-Control: no-cache to conditional requests; undo that.
  same((await fetch(signed, { headers: { 'If-None-Match': full.headers.get('etag')!, 'Cache-Control': 'max-age=0' } })).status, 304);
});
await check('unsigned and tampered links are refused', async () => {
  const plain = await realFetch(`${BASE}/api/storage/media/object/${encodeURIComponent('inkd')}/${encodeURIComponent(uid)}/scan%201.png`);
  const bad = await fetch(signed.replace(/.$/, (x) => (x === 'a' ? 'b' : 'a')));
  if (plain.status < 400 || bad.status < 400) throw new Error(`${plain.status}/${bad.status}`);
});
await check('media items, tags', async () => {
  m1 = await ins('media_items', { ...own, name: 'scan 1.png', display_name: 'CBCT scan', type: 'image', storage_path: path1, file_size: bytes.length, metadata: { exif: { iso: 100 } } });
  m2 = await ins('media_items', { ...own, name: 'gone.png', display_name: 'Missing', type: 'image', storage_path: `inkd/${uid}/gone.png` });
  await ok(sb.from('media_tags').insert([{ media_id: m1.id, tag: 'implant' }, { media_id: m1.id, tag: 'x-ray' }]));
  same((await ok(sb.from('media_tags').select('tag').eq('media_id', m1.id).order('tag'))).length, 2);
});
await check('repeat upserts keep one row and its id', async () => {
  const first = (await ok(sb.from('media_tags').select('id').eq('media_id', m1.id).eq('tag', 'implant').single())).id;
  await ok(sb.from('media_tags').upsert([{ media_id: m1.id, tag: 'implant' }], { onConflict: 'media_id,tag' }));
  same((await ok(sb.from('media_tags').select('id').eq('media_id', m1.id).eq('tag', 'implant'))).map((r: any) => r.id), [first]);
  // An empty answer would be shown to the user as "not saved".
  same((await ok(sb.from('media_tags').upsert([{ media_id: m1.id, tag: 'implant' }], { onConflict: 'media_id,tag' }).select('id'))).map((r: any) => r.id), [first]);
  for (const media of [m1, m2]) await ok(sb.from('sentence_media_links').upsert({ topic_id: t2.id, media_id: media.id, sentence_index: 3, sentence_text: 'S' }, { onConflict: 'topic_id,sentence_index' }));
  same((await ok(sb.from('sentence_media_links').select('media_id').eq('topic_id', t2.id))).map((r: any) => r.media_id), [m2.id]);
  await ok(sb.from('course_canvases').upsert({ course_id: c.id, background_color: '#111111' }, { onConflict: 'course_id' }));
  await ok(sb.from('course_canvases').delete().eq('course_id', c.id));
  const step = { course_id: c.id, kind: 'topic', ref_id: t2.id, step_index: 1 };
  for (let i = 0; i < 2; i++) await ok(sb.from('presentation_steps').upsert(step, { onConflict: 'course_id,kind,ref_id' }));
});
await check('folders', async () => { const f = await ins('media_folders', { ...own, name: 'F' }); for (let i = 0; i < 2; i++) await ok(sb.from('media_folder_items').upsert({ folder_id: f.id, media_id: m1.id }, { onConflict: 'folder_id,media_id', ignoreDuplicates: true })); });
await check('albums + reorder transaction', async () => {
  const a = await ins('albums', { ...own, name: 'Album' });
  const x = await ins('album_media', { album_id: a.id, media_id: m1.id, sort_order: 0 });
  const y = await ins('album_media', { album_id: a.id, media_id: m2.id, sort_order: 1 });
  same(await ok(sb.rpc('reorder_sequence', { _table: 'album_media', _ids: [y.id, x.id], _scope_id: a.id })), 2);
  same((await ok(sb.from('album_media').select('id').eq('album_id', a.id).order('sort_order'))).map((r: any) => r.id), [y.id, x.id]);
  same(await ok(sb.rpc('reorder_sequence', { _table: 'album_media', _ids: [x.id, crypto.randomUUID()], _scope_id: a.id })), 0);
});
await check('topic media + podcast links', async () => {
  await ins('topic_media', { topic_id: t1.id, media_id: m1.id });
  await ins('sentence_media_links', { topic_id: t1.id, media_id: m1.id, sentence_index: 0, sentence_text: 'Hi' });
  await ok(sb.from('podcast_plays').insert({ course_id: c.id, topic_id: t1.id, played_by: 'Test' }));
});
await check('canvas set', async () => {
  await ins('course_canvases', { course_id: c.id, admin_name: 'inkd' });
  const f = await ins('topic_frames', { course_id: c.id, topic_id: t1.id, x: 10.5, y: -3, admin_name: 'inkd' });
  same(Number(f.x), 10.5);
  await ins('topic_subframes', { course_id: c.id, topic_id: t1.id, admin_name: 'inkd' });
  const ff = await ins('free_frames', { course_id: c.id, label: 'Free', metadata: { a: [1] }, admin_name: 'inkd' });
  same(ff.metadata, { a: [1] });
  await ins('canvas_elements', { course_id: c.id, kind: 'text', style: { color: 'red' }, admin_name: 'inkd' });
  await ins('presentation_steps', { course_id: c.id, kind: 'topic', ref_id: f.id, step_index: 0, hidden: false, admin_name: 'inkd' });
});
await check('knowledge base', async () => { const k = await ins('knowledge_resources', { course_id: c.id, resource_id: crypto.randomUUID(), resource_type: 'notes', notes: 'Torque 35 Ncm', admin_name: 'inkd', created_by: uid }); await ins('course_kb_links', { course_id: c.id, kb_entry_id: k.id }); });
await check('prompt presets', () => ins('ai_prompt_presets', { name: 'P', prompt: 'Write', created_by: uid, admin_name: 'inkd' }));
await check('library health', async () => { const h = await ok(sb.functions.invoke('library-health', { body: {} })); same([h.totals.items, h.totals.missing, h.totals.objects], [2, 1, 1]); });
await check('missing-file scan', async () => { await ok(sb.rpc('refresh_media_file_missing')); same((await ok(sb.from('media_items').select('file_missing').eq('id', m2.id).single())).file_missing, true); });
await check('AI usage counter', () => ok(sb.rpc('check_and_increment_ai_usage')));
await check('email is saved, not sent', async () => {
  await ins('email_templates', { template_key: 'welcome_t', trigger_event: 'custom', subject: 'Hi {{name}}', body_html: '<p>{{name}}</p>', enabled: true });
  same((await ok(sb.functions.invoke('send-transactional-email', { body: { templateKey: 'welcome_t', toEmail: 'p@example.test', data: { name: 'Pat' } } }))).reason, 'offline_saved');
  same((await ok(sb.from('email_outbox').select('subject,status'))).at(-1), { subject: 'Hi Pat', status: 'logged' });
});

const TABLES = 'tenants profiles user_roles user_tenants super_admin_scopes user_resource_access course_tenants topic_tenants media_tenants album_tenants audit_log client_errors app_events access_requests watermark_settings ai_usage'.split(' ');
for (const t of TABLES) await check(`read ${t}`, () => ok(sb.from(t).select('*').limit(3)));

let floating: any, elsewhere: any;
await check('3D space: planets and floating media', async () => {
  const { blankObject, objectToRow, rowToObject } = await import('../src/lib/space/model');
  const file = async (name: string) => { await ok(sb.storage.from('media').upload(`inkd/${uid}/${name}`, new Blob([bytes]), { contentType: 'image/png' })); return ins('media_items', { ...own, name, display_name: name, type: 'image', storage_path: `inkd/${uid}/${name}` }); };
  floating = await file('floating.png');
  elsewhere = await file('elsewhere.png');
  const priv = await ins('courses', { ...own, title: 'Private space' });
  const star = blankObject('star', c.id, { id: crypto.randomUUID(), mediaId: floating.id, pos: [1.5, -2, 3], quat: [0, 0.6, 0, 0.8], size: 4, inPath: true });
  await ins('canvas_elements', objectToRow(star, 'inkd'));
  await ins('canvas_elements', objectToRow(blankObject('planet', priv.id, { id: crypto.randomUUID(), mediaId: elsewhere.id }), 'inkd'));
  const back = rowToObject(await ok(sb.from('canvas_elements').select('*').eq('id', star.id).single()))!;
  same([back.pos, back.quat, back.size, back.mediaId, back.inPath], [star.pos, star.quat, 4, floating.id, true]);
});

let tenant: any;
await check('unlinked media', () => ins('media_items', { ...own, name: 'hidden.png', display_name: 'Hidden', type: 'image', storage_path: `inkd/${uid}/hidden.png` }));
await check('tenants', async () => { await users({ action: 'create_tenant', slug: 'clinic-b', display_name: 'Clinic B' }); tenant = (await ok(sb.from('tenants').select('*').eq('slug', 'clinic-b').single())); });
await check('create user with limits', () => users({ action: 'create', email: 'viewer@example.test', display_name: 'Viewer', tenant_id: tenant.id, roles: ['presenter', 'podcast'], allowed_course_ids: [c.id], access_code: 'viewer-code' }));
await check('share course with workspace', () => users({ action: 'tenant_attach_resource', tenantId: tenant.id, kind: 'course', resourceId: c.id }));
await check('list users', async () => same((await users({ action: 'list' })).users.length, 2));
await check('list resources', () => users({ action: 'tenant_list_resources', tenantId: tenant.id, kind: 'course' }));
let req: any;
await check('access request', async () => {
  const r = await realFetch(`${BASE}/api/functions/access-request-submit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ first_name: 'Asha', last_name: 'Rao', designation: 'Dentist', address: '12 Long Street, City', pin_code: '560001', mobile: '+919812345678', email: 'asha@example.test', form_started_at: Date.now() - 60000, elapsed_ms: 60000, website: '' }) });
  const j: any = await r.json();
  if (!r.ok) throw new Error(`${r.status} ${JSON.stringify(j)}`);
  req = (await ok(sb.from('access_requests').select('*').eq('email', 'asha@example.test').single()));
});
let ashaCode = '';
await check('approve request', async () => { const r = await users({ action: 'approve_request', requestId: req.id, tenant_id: tenant.id, allowed_course_ids: [c.id] }); ashaCode = r.accessCode ?? r.access_code ?? r.plainCode; if (!ashaCode) throw new Error(Object.keys(r).join()); });

await fb.logOut();
await check('wrong code refused', async () => Boolean((await fb.signInWithAccessCode('viewer@example.test', 'nope-nope')).error));
await check('requester signs in', async () => same((await fb.signInWithAccessCode('asha@example.test', ashaCode)).error, null));
await fb.logOut();
await check('viewer signs in', async () => same((await fb.signInWithAccessCode('viewer@example.test', 'viewer-code')).error, null));
await check('viewer sees only the allowed course and its media', async () => {
  same((await ok(sb.from('courses').select('id'))).map((r: any) => r.id), [c.id]);
  same((await ok(sb.from('topics').select('id'))).length, 2);
  await ok(sb.storage.from('media').createSignedUrl(path1));
});
await check('viewer sees the 3D space of allowed courses only, and cannot change it', async () => {
  const rows = await ok(sb.from('canvas_elements').select('id,course_id,kind').in('kind', ['space-planet', 'space-star']));
  same(rows.map((r: any) => [r.course_id, r.kind]), [[c.id, 'space-star']]);
  await ok(sb.storage.from('media').createSignedUrl(`inkd/${uid}/floating.png`));
  const other = await sb.storage.from('media').createSignedUrl(`inkd/${uid}/elsewhere.png`);
  if (!other.error && other.data) throw new Error('media of another space can be opened');
  const up = await sb.from('canvas_elements').update({ x: 99 }).eq('id', rows[0].id).select('id');
  const del = await sb.from('canvas_elements').delete().eq('id', rows[0].id).select('id');
  const add = await sb.from('canvas_elements').insert({ course_id: c.id, kind: 'space-star', style: {} }).select('id');
  for (const r of [up, del, add]) if (!r.error && r.data?.length) throw new Error('a viewer changed the space');
});
await check('viewer cannot write courses', async () => Boolean((await sb.from('courses').insert({ user_id: uid, title: 'no' }).select().single()).error));
await check('viewer cannot manage users', async () => Boolean((await sb.functions.invoke('manage-users', { body: { action: 'list' } })).error));
await check('viewer cannot read audit log', async () => { const r = await sb.from('audit_log').select('*'); return Boolean(r.error) || r.data.length === 0; });
await check('viewer cannot sign hidden media', async () => { const r = await sb.storage.from('media').createSignedUrl(`inkd/${uid}/hidden.png`); return Boolean(r.error) || !r.data; });
await fb.logOut();
await check('owner signs back in', async () => same((await fb.signInWithAccessCode(OWNER.email, OWNER.accessCode)).error, null));
await check('3D lessons are served sealed', async () => {
  const { default: JSZip } = await import('jszip');
  const { lessonAddress } = await import('../src/components/media/LessonViewer');
  const zip = new JSZip();
  zip.file('skull/index.html', '<!doctype html><html><head><title>L</title></head><body><script src="app.js"></script></body></html>');
  zip.file('skull/app.js', 'let x = 1;'.repeat(500), { compression: 'DEFLATE' });
  zip.file('skull/data/bones.json', '{"a":1}');
  zip.file('other/secret.txt', 'outside');
  const put = async (name: string, z: any) => {
    const p = `inkd/${uid}/${name}`;
    await ok(sb.storage.from('media').upload(p, new Blob([await z.generateAsync({ type: 'arraybuffer' })]), { contentType: 'application/zip' }));
    return lessonAddress((await ok(sb.storage.from('media').createSignedUrl(p))).signedUrl)!.replace(/index\.html$/, '');
  };
  // Two folders at the top: not one lesson, so nothing is served.
  same((await realFetch(BASE + (await put('two tops.zip', zip)) + 'index.html')).status, 404);
  zip.remove('other');
  const at = BASE + (await put('leçon 1.zip', zip));
  const page = await realFetch(at + 'index.html');
  const html = await page.text();
  same(page.status, 200);
  if (!/<head><script>\(\(\)=>/.test(html)) throw new Error('bridge is not first');
  const csp = page.headers.get('content-security-policy')!;
  for (const need of ["default-src 'none'", 'sandbox allow-scripts allow-pointer-lock', `connect-src ${at} blob: data:`, "frame-src 'none'"]) if (!csp.includes(need)) throw new Error('policy lacks ' + need);
  if (/allow-same-origin|allow-popups|allow-top-navigation|https:/.test(csp)) throw new Error('policy too open');
  const js = await realFetch(at + 'app.js');
  same([js.headers.get('content-type')!.split(';')[0], (await js.text()).length], ['text/javascript', 5000]);
  same((await realFetch(at + 'app.js', { headers: { 'If-None-Match': js.headers.get('etag')!, 'Cache-Control': 'max-age=0' } })).status, 304);
  same(await (await realFetch(at + 'data/bones.json')).json(), { a: 1 });
  for (const bad of ['nope.js', '..%2f..%2fsecret.txt', 'data', 'skull/app.js']) same([bad, (await realFetch(at + bad)).status], [bad, 404]);
  const key = at.split('/')[5].split('.');
  const forged = (e: string, t: string, p: string) => realFetch(`${BASE}/api/lesson/${e}.${t}.${p}/index.html`).then((r) => r.status);
  same(await forged(key[0], key[1], Buffer.from(path1).toString('base64url')), 401);
  same(await forged(String(Number(key[0]) + 60), key[1], key[2]), 401);
  same(await forged('x', '', ''), 401);
  const png = lessonAddress((await ok(sb.storage.from('media').createSignedUrl(path1))).signedUrl)!;
  same((await realFetch(BASE + png)).status, 422);
});
await check('damaged lesson zips are refused', async () => {
  const { lessonAddress } = await import('../src/components/media/LessonViewer');
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  zip.file('index.html', '<p>'.repeat(4000));
  const good = Buffer.from(await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' }));
  const lying = Buffer.from(good); // claims a smaller size than it inflates to
  const dir = lying.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  lying.writeUInt32LE(100, dir + 24);
  const cut = good.subarray(0, good.length - 30);
  for (const [i, b] of [lying, cut, Buffer.alloc(0), Buffer.from('PK')].entries()) {
    const p = `inkd/${uid}/bad${i}.zip`;
    await ok(sb.storage.from('media').upload(p, new Blob([new Uint8Array(b)]), { contentType: 'application/zip' }));
    same([i, (await realFetch(BASE + lessonAddress((await ok(sb.storage.from('media').createSignedUrl(p))).signedUrl)!)).status], [i, 422]);
  }
});
await check('delete file', async () => { await ok(sb.storage.from('media').remove([path1])); return (await fetch(signed)).status === 404; });
await check('delete user', async () => { const v = (await ok(sb.from('profiles').select('user_id').eq('email', 'viewer@example.test').single())); await users({ action: 'delete', userId: v.user_id }); });
await check('delete course', async () => { await ok(sb.from('courses').delete().eq('id', c.id)); same((await ok(sb.from('topics').select('id').eq('course_id', c.id))).length, 0); });

console.log(`${passed} passed, ${failures.length} failed`);
for (const f of failures) console.log(' FAIL', f);
process.exit(failures.length ? 1 : 0);
