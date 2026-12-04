// Local WhatsApp simulator: drives the real flow with no Meta account.
//   node scripts/simulate.js          -> scripted full demo (book, photo, same-as-last-time, track, dashboard actions, reminder)
//   node scripts/simulate.js -i       -> interactive: type a reply id (e.g. m_book), a number from the shown options, or free text
process.env.DRY_RUN = '1';
const os = require('os'), fs = require('fs'), path = require('path'), readline = require('readline');
const W = require('../src/wa'); const { Repo } = require('../src/store'); const JsonStore = require('../src/store/json');
const { handle } = require('../src/flow'); const admin = require('../src/admin'); const { sendReminders } = require('../src/reminders');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcsim-'));
const repo = new Repo(new JsonStore(path.join(dir, 'store.json')), path.join(__dirname, '..', 'data'));
const PHONE = '13015550123', NAME = 'Akosua Mensah';
let lastIds = [];
function show(m) {
  lastIds = [];
  if (m.type === 'text') return console.log('  🤖 ' + m.text.body.replace(/\n/g, '\n     '));
  if (m.type === 'image') return console.log(`  🖼  [image ${path.basename(m.image.link)}] ${m.image.caption || ''}`);
  if (m.type === 'template') return console.log(`  📨 [template ${m.template.name}] ${m.template.components[0].parameters.map(p => p.text).join(' | ')}`);
  const i = m.interactive; console.log('  🤖 ' + i.body.text.replace(/\n/g, '\n     '));
  const opts = i.type === 'button' ? i.action.buttons.map(b => b.reply) : i.action.sections[0].rows;
  opts.forEach((o, n) => { lastIds.push(o.id); console.log(`     [${n + 1}] ${o.title}${o.description ? '  — ' + o.description : ''}   (${o.id})`); });
}
async function say(inc) { console.log(`\n👤 ${inc.id || inc.text || '[' + inc.type + ']'}`); for (const m of await handle(repo, { from: PHONE, name: NAME, ...inc })) show(m); }
const tap = (id) => say({ type: 'button', id });
async function scripted() {
  await say({ type: 'text', text: 'Hi' });
  await tap('m_book'); await tap('it_barrel'); await tap('q_2'); await tap('ad_more'); await tap('it_large'); await say({ type: 'text', text: '4' });
  await tap('ad_photo'); await say({ type: 'image', mediaId: 'MEDIA123' }); await tap('it_done');
  await tap('city_Kumasi'); await tap('ct_TC-OCT'); await tap(lastIds[0]);
  await say({ type: 'text', text: '1234 Main St, Laurel, MD 20707' }); await tap('cf_yes');
  const code = (await repo.db.all('bookings'))[0].code;
  console.log('\n=== Shipper dashboard: approve photo estimate ===');
  const pe = (await repo.db.all('photo_estimates'))[0]; await admin.approveEstimate(repo, pe.id, '1 medium box + 1 bag of rice', 160); W.outbox.splice(0).forEach(o => show(o));
  console.log('\n=== Day-before reminder job (clock set to day before pickup) ===');
  const b = await repo.booking(code); const real = repo.now; repo.now = () => new Date(new Date(b.pickup_date + 'T12:00:00Z').getTime() - 864e5);
  console.log('  sent:', await sendReminders(repo)); W.outbox.splice(0).forEach(o => show(o)); repo.now = real;
  console.log('\n=== Shipper: container TC-OCT "Container loaded" to all ===');
  console.log('  sent to:', await admin.containerStatus(repo, 'TC-OCT', 'Container loaded', 'Ship leaves Oct 31.')); W.outbox.splice(0).forEach(o => show(o));
  await say({ type: 'text', text: 'hello' }); await tap('m_track'); await tap('tr_' + code);
  await say({ type: 'text', text: 'menu' }); await tap('m_same'); await tap('ct_TC-OCT'); await tap(lastIds[1]); await tap('as_yes'); await tap('cf_yes');
  await tap('m_price'); await tap('city_Accra');
  await tap('m_talk'); await tap('tk_call'); await say({ type: 'audio', mediaId: 'VOICE1' });
  console.log(`\nStore written to ${dir}/store.json`);
}
async function interactive() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  console.log('Type Hi to start. Enter an option number, a reply id, text, "photo", "voice", or "quit".');
  for await (const line of rl) {
    const t = line.trim(); if (t === 'quit') break;
    if (t === 'photo') await say({ type: 'image', mediaId: 'SIM' + Date.now() }); else if (t === 'voice') await say({ type: 'audio', mediaId: 'V' + Date.now() });
    else if (/^\d+$/.test(t) && lastIds[+t - 1] && !(t.length <= 2 && lastIds[0] === 'q_1' && +t > 3)) await tap(lastIds[+t - 1]);
    else if (/^[a-z]+_[\w-]+$/.test(t)) await tap(t); else await say({ type: 'text', text: t });
  }
  rl.close();
}
(process.argv.includes('-i') ? interactive() : scripted()).catch(e => { console.error(e); process.exit(1); });
