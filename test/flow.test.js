process.env.DRY_RUN = '1'; process.env.VERIFY_TOKEN = 'vt'; process.env.APP_SECRET = 'sec'; process.env.ADMIN_PASSWORD = 'pw';
const test = require('node:test'); const assert = require('node:assert');
const os = require('os'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const W = require('../src/wa'); const { Repo } = require('../src/store'); const JsonStore = require('../src/store/json');
const { handle, parseWebhook } = require('../src/flow'); const admin = require('../src/admin'); const { sendReminders } = require('../src/reminders');
const { createServer, validSignature } = require('../src/server'); const { makeJwt, colLetter, SheetsStore } = require('../src/store/sheets');
const NOW = new Date('2026-10-26T15:00:00Z');
function mkRepo() { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'tct-')); const r = new Repo(new JsonStore(path.join(d, 's.json')), path.join(__dirname, '..', 'data')); r.now = () => NOW; return r; }
const all = [];
function checkLimits(m) {
  all.push(m);
  if (m.type !== 'interactive') return;
  const i = m.interactive; assert.ok(i.body.text.length <= 1024);
  if (i.type === 'button') { assert.ok(i.action.buttons.length <= 3); i.action.buttons.forEach(b => assert.ok(b.reply.title.length <= 20, b.reply.title)); }
  else { const rows = i.action.sections.flatMap(s => s.rows); assert.ok(rows.length <= 10); assert.ok(i.action.button.length <= 20);
    rows.forEach(r => { assert.ok(r.title.length <= 24, r.title); assert.ok(!r.description || r.description.length <= 72, r.description); }); }
}
const ids = (m) => m.interactive.type === 'button' ? m.interactive.action.buttons.map(b => b.reply.id) : m.interactive.action.sections[0].rows.map(r => r.id);
async function say(repo, inc, from = '13015550123') { const out = await handle(repo, { from, name: 'Kwame Asante', ...inc }); out.forEach(checkLimits); return out; }
const tap = (repo, id, from) => say(repo, { type: 'button', id }, from);
const bodyOf = (out) => out.map(m => m.text?.body || m.interactive?.body.text || '').join('\n');

async function book(repo, from) {
  await say(repo, { type: 'text', text: 'Hi' }, from); await tap(repo, 'm_book', from); await tap(repo, 'it_barrel', from); await tap(repo, 'q_2', from);
  await tap(repo, 'it_done', from); const ct = await tap(repo, 'city_Accra', from);
  assert.ok(ids(ct[0]).includes('ct_TC-OCT')); const days = await tap(repo, 'ct_TC-OCT', from);
  const d = ids(days[0]); assert.ok(d.every(x => x.slice(3) <= '2026-10-30' && x.slice(3) > '2026-10-26'), 'days before cutoff');
  await tap(repo, d[0], from); const conf = await say(repo, { type: 'text', text: '9 Elm Ct, Laurel MD 20708' }, from);
  assert.match(bodyOf(conf), /\$360/); assert.match(bodyOf(conf), /confirmed at pickup/);
  const done = await tap(repo, 'cf_yes', from); const code = bodyOf(done).match(/GH-\d{4}/)[0];
  assert.match(bodyOf(done), /confirmed at pickup/); return code;
}

test('menu for new customer has no Same-as-last-time; returning greeted by name with it', async () => {
  const repo = mkRepo(); let out = await say(repo, { type: 'text', text: 'hello' });
  assert.ok(!ids(out[0]).includes('m_same')); assert.deepStrictEqual(ids(out[0]), ['m_book', 'm_price', 'm_track', 'm_talk']);
  await book(repo); out = await say(repo, { type: 'text', text: 'Hi' });
  assert.match(bodyOf(out), /Welcome back, Kwame/); assert.ok(ids(out[0]).includes('m_same'));
});
test('full booking writes booking, items, event; tracking by code', async () => {
  const repo = mkRepo(); const code = await book(repo); const b = await repo.booking(code);
  assert.strictEqual(b.receiver_city, 'Accra'); assert.strictEqual(b.container_id, 'TC-OCT'); assert.strictEqual(b.zip, '20708'); assert.strictEqual(+b.quoted_total, 360);
  assert.strictEqual((await repo.itemsFor(code))[0].qty, 2);
  const tr = await say(repo, { type: 'text', text: `where is ${code.toLowerCase()}?` }); assert.match(bodyOf(tr), new RegExp(code)); assert.match(bodyOf(tr), /✅ Booked/);
  assert.match(bodyOf(await say(repo, { type: 'text', text: 'GH-0000' })), /could not find/);
});
test('same as last time reuses items, city, address', async () => {
  const repo = mkRepo(); await book(repo); await say(repo, { type: 'text', text: 'menu' });
  const out = await tap(repo, 'm_same'); assert.match(bodyOf(out), /2 × Blue barrel/);
  const days = await tap(repo, 'ct_TC-OCT'); const a = await tap(repo, ids(days[0])[1]); assert.deepStrictEqual(ids(a[0]), ['as_yes', 'as_new']);
  const c = await tap(repo, 'as_yes'); assert.match(bodyOf(c), /9 Elm Ct/); await tap(repo, 'cf_yes');
  assert.strictEqual((await repo.bookingsFor('13015550123')).length, 2);
});
test('photo estimate -> queue -> shipper approve sends estimate', async () => {
  const repo = mkRepo(); await say(repo, { type: 'text', text: 'hi' }); await tap(repo, 'm_book');
  const r = await say(repo, { type: 'image', mediaId: 'M1' }); assert.match(bodyOf(r), /Checking your items/); assert.match(bodyOf(r), /confirmed at pickup/);
  await tap(repo, 'it_done'); await tap(repo, 'city_Tamale'); const days = await tap(repo, 'ct_TC-OCT'); await tap(repo, ids(days[0])[0]);
  await say(repo, { type: 'location', location: { latitude: 39.1, longitude: -76.8, address: '1 Konterra Dr, Laurel MD 20707' } }); const done = await tap(repo, 'cf_yes');
  const code = bodyOf(done).match(/GH-\d{4}/)[0]; const pe = (await repo.db.all('photo_estimates'))[0];
  assert.strictEqual(pe.status, 'pending'); assert.strictEqual(pe.booking_code, code);
  W.outbox.length = 0; await admin.approveEstimate(repo, pe.id, '1 large box', 135);
  assert.match(W.outbox[0].text.body, /Estimate: \$135/); assert.strictEqual((await repo.db.all('photo_estimates'))[0].status, 'approved');
  assert.strictEqual(+(await repo.booking(code)).quoted_total, 135);
});
test('qty buttons max 3, typed qty works; voice + call me create handoffs', async () => {
  const repo = mkRepo(); await say(repo, { type: 'text', text: 'hi' }); await tap(repo, 'm_book'); const q = await tap(repo, 'it_tv');
  assert.strictEqual(q[0].type, 'image'); assert.deepStrictEqual(ids(q[1]), ['q_1', 'q_2', 'q_3']);
  assert.match(bodyOf(await say(repo, { type: 'text', text: '5' })), /5 × TV/);
  await say(repo, { type: 'audio', mediaId: 'A1' }); await tap(repo, 'm_talk'); await tap(repo, 'tk_call');
  assert.deepStrictEqual((await repo.db.all('handoffs')).map(h => h.kind), ['voice note', 'call me']);
});
test('containers: closed/past-cutoff/full hidden; examples labelled', async () => {
  const repo = mkRepo(); const rows = ids((await (async () => { await say(repo, { type: 'text', text: 'hi' }); await tap(repo, 'm_book'); await tap(repo, 'it_bag'); await tap(repo, 'q_1'); await tap(repo, 'it_done'); return tap(repo, 'city_Accra'); })())[0]);
  assert.deepStrictEqual(rows, ['ct_TC-OCT', 'ct_EX-NOV', 'ct_EX-DEC']);
  const late = mkRepo(); late.now = () => new Date('2026-11-01T15:00:00Z'); assert.deepStrictEqual((await late.openContainers()).map(c => c.id), ['EX-NOV', 'EX-DEC']);
  const desc = (await repo.containers()); assert.ok(desc.find(c => c.id === 'EX-NOV').real === false && desc.find(c => c.id === 'TC-OCT').real === true);
});
test('container status to all uses template; reminder day before, once', async () => {
  const repo = mkRepo(); const code = await book(repo); await book(repo, '12405550000');
  W.outbox.length = 0; const sent = await admin.containerStatus(repo, 'TC-OCT', 'Container loaded');
  assert.strictEqual(sent.length, 2); assert.ok(W.outbox.every(o => o.type === 'template' && o.template.name === 'container_status_update'));
  assert.strictEqual((await repo.booking(code)).current_status, 'Container loaded');
  const repo2 = mkRepo(); const c2 = await book(repo2); const pd = (await repo2.booking(c2)).pickup_date;
  repo2.now = () => new Date(new Date(pd + 'T15:00:00Z').getTime() - 864e5); W.outbox.length = 0;
  assert.deepStrictEqual(await sendReminders(repo2), [c2]); assert.deepStrictEqual(await sendReminders(repo2), []);
  assert.strictEqual(W.outbox[0].template.name, 'pickup_reminder');
});
test('builders reject out-of-limit messages', () => {
  assert.throws(() => W.buttons('x', [1, 2, 3, 4].map(i => ({ id: 'a' + i, title: 't' }))));
  assert.throws(() => W.buttons('x', [{ id: 'a', title: 'x'.repeat(21) }]));
  assert.throws(() => W.list('x', 'b', Array.from({ length: 11 }, (_, i) => ({ id: 'r' + i, title: 't' }))));
  assert.throws(() => W.list('x', 'b', [{ id: 'r', title: 'x'.repeat(25) }]));
  assert.throws(() => W.list('x', 'b', [{ id: 'r', title: 't', description: 'x'.repeat(73) }]));
  assert.ok(all.length > 40, 'all flow messages were limit-checked');
});
test('parseWebhook handles text, list/button reply, image, audio, location', () => {
  const v = { contacts: [{ wa_id: '1', profile: { name: 'Ama' } }], messages: [
    { from: '1', id: 'a', type: 'text', text: { body: 'hi' } }, { from: '1', id: 'b', type: 'interactive', interactive: { type: 'list_reply', list_reply: { id: 'm_book', title: 'x' } } },
    { from: '1', id: 'c', type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: 'q_1', title: '1' } } },
    { from: '1', id: 'd', type: 'image', image: { id: 'IMG' } }, { from: '1', id: 'e', type: 'audio', audio: { id: 'AUD' } }, { from: '1', id: 'f', type: 'location', location: { latitude: 1, longitude: 2 } }] };
  const p = parseWebhook({ entry: [{ changes: [{ value: v }] }] });
  assert.deepStrictEqual(p.map(x => x.type), ['text', 'button', 'button', 'image', 'audio', 'location']); assert.strictEqual(p[0].name, 'Ama'); assert.strictEqual(p[1].id, 'm_book');
});
test('HTTP: verify handshake, signature check, dashboard auth', async () => {
  const repo = mkRepo(); await book(repo); const srv = createServer(repo); await new Promise(r => srv.listen(0, r)); const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    let r = await fetch(`${base}/webhook?hub.mode=subscribe&hub.verify_token=vt&hub.challenge=42`); assert.strictEqual(await r.text(), '42');
    r = await fetch(`${base}/webhook?hub.mode=subscribe&hub.verify_token=no&hub.challenge=42`); assert.strictEqual(r.status, 403);
    const body = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from: '19999', id: 'w1', type: 'text', text: { body: 'hi' } }] } }] }] });
    r = await fetch(`${base}/webhook`, { method: 'POST', body, headers: { 'x-hub-signature-256': 'sha256=bad' } }); assert.strictEqual(r.status, 401);
    const sig = 'sha256=' + crypto.createHmac('sha256', 'sec').update(body).digest('hex'); W.outbox.length = 0;
    r = await fetch(`${base}/webhook`, { method: 'POST', body, headers: { 'x-hub-signature-256': sig } }); assert.strictEqual(r.status, 200);
    await new Promise(r => setTimeout(r, 100)); assert.strictEqual(W.outbox[0].to, '19999'); assert.strictEqual(W.outbox[0].interactive.type, 'list');
    r = await fetch(`${base}/admin`); assert.strictEqual(r.status, 401);
    r = await fetch(`${base}/admin`, { headers: { Authorization: 'Basic ' + Buffer.from('x:pw').toString('base64') } }); const html = await r.text();
    assert.match(html, /Pickups by day/); assert.match(html, /GH-\d{4}/); assert.match(html, /Send status to all/);
    assert.ok(validSignature(Buffer.from('a'), 'sha256=' + crypto.createHmac('sha256', 'k').update('a').digest('hex'), 'k'));
  } finally { srv.close(); }
});
test('Sheets adapter: JWT signs, column letters, row ops via fake API', async () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  const jwt = makeJwt('sa@x.iam.gserviceaccount.com', privateKey); const [h, c, s] = jwt.split('.');
  assert.ok(crypto.verify('RSA-SHA256', Buffer.from(`${h}.${c}`), publicKey, Buffer.from(s, 'base64url')));
  assert.strictEqual(colLetter(0), 'A'); assert.strictEqual(colLetter(26), 'AA');
  const sheet = { customers: [['phone', 'name'], ['1', 'Ama']] }; const calls = [];
  const fake = async (url, opt = {}) => { calls.push([opt.method || 'GET', decodeURIComponent(url)]);
    if (url.includes('oauth2')) return { json: async () => ({ access_token: 't', expires_in: 3600 }) };
    if ((opt.method || 'GET') === 'GET') return { json: async () => ({ values: sheet.customers }) };
    return { json: async () => ({}) }; };
  const st = new SheetsStore({ sheetId: 'S', email: 'sa@x', key: privateKey, fetchImpl: fake });
  assert.deepStrictEqual(await st.all('customers'), [{ phone: '1', name: 'Ama' }]);
  await st.update('customers', 'phone', '1', { name: 'Ama B' }); assert.ok(calls.some(([m, u]) => m === 'PUT' && u.includes('customers!A2:B2')));
  await st.insert('customers', { phone: '2', name: 'Kofi' }); assert.ok(calls.some(([m, u]) => m === 'POST' && u.includes(':append')));
});
