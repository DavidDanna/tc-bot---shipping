// WhatsApp Cloud API message builders (enforce real limits) + sender.
const cfg = require('./config');
const L = { buttons: 3, btnTitle: 20, rows: 10, rowTitle: 24, rowDesc: 72, listButton: 20, header: 60, body: 1024, footer: 60, sectionTitle: 24, id: 200 };
function chk(cond, msg) { if (!cond) throw new Error('WhatsApp limit: ' + msg); }
const text = (body) => ({ type: 'text', text: { body, preview_url: false } });
function buttons(body, btns, footer) {
  chk(btns.length >= 1 && btns.length <= L.buttons, 'max 3 reply buttons');
  chk(body.length <= L.body, 'body 1024');
  btns.forEach(b => chk(b.title.length <= L.btnTitle, `button title 20: "${b.title}"`));
  const m = { type: 'interactive', interactive: { type: 'button', body: { text: body },
    action: { buttons: btns.map(b => ({ type: 'reply', reply: { id: b.id, title: b.title } })) } } };
  if (footer) { chk(footer.length <= L.footer, 'footer 60'); m.interactive.footer = { text: footer }; }
  return m;
}
function list(body, button, rows, { header, footer, section = 'Choose one' } = {}) {
  chk(rows.length >= 1 && rows.length <= L.rows, 'list 1-10 rows');
  chk(button.length <= L.listButton, 'list button 20'); chk(body.length <= L.body, 'body 1024');
  chk(section.length <= L.sectionTitle, 'section title 24');
  rows.forEach(r => { chk(r.title.length <= L.rowTitle, `row title 24: "${r.title}"`); chk(!r.description || r.description.length <= L.rowDesc, `row desc 72: "${r.description}"`); });
  const m = { type: 'interactive', interactive: { type: 'list', body: { text: body },
    action: { button, sections: [{ title: section, rows: rows.map(r => ({ id: r.id, title: r.title, ...(r.description ? { description: r.description } : {}) })) }] } } };
  if (header) { chk(header.length <= L.header, 'header 60'); m.interactive.header = { type: 'text', text: header }; }
  if (footer) { chk(footer.length <= L.footer, 'footer 60'); m.interactive.footer = { text: footer }; }
  return m;
}
const image = (file, caption) => ({ type: 'image', image: { link: `${cfg.baseUrl || 'http://localhost:' + cfg.port}/img/${file}`, ...(caption ? { caption } : {}) } });
const template = (name, params) => ({ type: 'template', template: { name, language: { code: cfg.tplLang },
  components: [{ type: 'body', parameters: params.map(p => ({ type: 'text', text: String(p) })) }] } });

const outbox = []; // dry-run log
async function send(to, msg) {
  const payload = { messaging_product: 'whatsapp', recipient_type: 'individual', to: String(to).replace(/[^0-9]/g, ''), ...msg };
  if (cfg.dryRun) { outbox.push(payload); return { dryRun: true }; }
  const r = await fetch(`https://graph.facebook.com/${cfg.graph}/${cfg.phoneNumberId}/messages`, {
    method: 'POST', headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) console.error('WhatsApp send failed', r.status, JSON.stringify(j));
  return j;
}
async function downloadMedia(id) { // returns Buffer or null
  if (cfg.dryRun) return null;
  const h = { Authorization: `Bearer ${cfg.token}` };
  const meta = await (await fetch(`https://graph.facebook.com/${cfg.graph}/${id}`, { headers: h })).json();
  if (!meta.url) return null;
  return Buffer.from(await (await fetch(meta.url, { headers: h })).arrayBuffer());
}
module.exports = { L, text, buttons, list, image, template, send, outbox, downloadMedia };
