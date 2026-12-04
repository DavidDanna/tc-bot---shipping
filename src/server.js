const http = require('http'), crypto = require('crypto'), fs = require('fs'), path = require('path');
const cfg = require('./config'); const W = require('./wa'); const { Repo } = require('./store');
const { handle, parseWebhook } = require('./flow'); const admin = require('./admin'); const { sendReminders } = require('./reminders'); const dash = require('./dashboard');

function validSignature(raw, header, secret = cfg.appSecret) {
  if (!secret) return true; // dev only; set APP_SECRET in production
  if (!header || !header.startsWith('sha256=')) return false;
  const exp = Buffer.from('sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex'));
  const got = Buffer.from(header); return got.length === exp.length && crypto.timingSafeEqual(got, exp);
}
const seen = new Set(); // dedupe Meta retries
async function processWebhook(repo, body) {
  for (const inc of parseWebhook(body)) {
    if (inc.msgId && seen.has(inc.msgId)) continue; if (inc.msgId) seen.add(inc.msgId);
    if (inc.type === 'image' && inc.mediaId) saveMedia(inc.mediaId).catch(() => {});
    for (const m of await handle(repo, inc)) await W.send(inc.from, m);
  }
}
async function saveMedia(id) { const buf = await W.downloadMedia(id); if (!buf) return; const d = path.join(cfg.dataDir, 'photos'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, id + '.jpg'), buf); }

function createServer(repo = new Repo()) {
  return http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'); const chunks = []; for await (const c of req) chunks.push(c); const raw = Buffer.concat(chunks);
    const send = (code, body, type = 'text/plain') => { res.writeHead(code, { 'Content-Type': type }); res.end(body); };
    try {
      if (u.pathname === '/webhook' && req.method === 'GET') {
        const q = u.searchParams; if (q.get('hub.mode') === 'subscribe' && q.get('hub.verify_token') === cfg.verifyToken && cfg.verifyToken) return send(200, q.get('hub.challenge'));
        return send(403, 'forbidden');
      }
      if (u.pathname === '/webhook' && req.method === 'POST') {
        if (!validSignature(raw, req.headers['x-hub-signature-256'])) return send(401, 'bad signature');
        send(200, 'ok'); // ack fast; Meta retries otherwise
        return processWebhook(repo, JSON.parse(raw.toString() || '{}')).catch(e => console.error('flow error', e));
      }
      if (u.pathname.startsWith('/img/')) { const f = path.join(__dirname, '..', 'public', 'img', path.basename(u.pathname)); return fs.existsSync(f) ? send(200, fs.readFileSync(f), 'image/jpeg') : send(404, 'no'); }
      if (u.pathname === '/health') return send(200, 'ok');
      if (u.pathname.startsWith('/admin')) {
        const auth = Buffer.from((req.headers.authorization || '').replace('Basic ', ''), 'base64').toString().split(':')[1];
        if (auth !== cfg.adminPassword) { res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="TC admin"' }); return res.end('login'); }
        if (u.pathname.startsWith('/admin/photo/')) { const f = path.join(cfg.dataDir, 'photos', path.basename(u.pathname) + '.jpg'); return fs.existsSync(f) ? send(200, fs.readFileSync(f), 'image/jpeg') : send(404, 'no photo saved'); }
        if (req.method === 'POST') {
          const f = Object.fromEntries(new URLSearchParams(raw.toString()));
          if (u.pathname === '/admin/estimate') await admin.approveEstimate(repo, f.id, f.items, f.total);
          if (u.pathname === '/admin/container') await admin.containerStatus(repo, f.container, f.status, f.note);
          if (u.pathname === '/admin/booking') await admin.setBookingStatus(repo, f.code, f.status);
          if (u.pathname === '/admin/handoff') await repo.db.update('handoffs', 'id', f.id, { status: 'done' });
          res.writeHead(303, { Location: '/admin' }); return res.end();
        }
        return send(200, await dash.render(repo), 'text/html; charset=utf-8');
      }
      send(404, 'not found');
    } catch (e) { console.error(e); if (!res.headersSent) send(500, 'error'); }
  });
}
module.exports = { createServer, validSignature, processWebhook };
if (require.main === module) {
  const repo = new Repo(); createServer(repo).listen(cfg.port, () => console.log(`TC bot on :${cfg.port}  webhook /webhook  dashboard /admin${cfg.dryRun ? '  (DRY RUN: no WhatsApp token)' : ''}`));
  setInterval(() => { if (new Date().toLocaleString('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false }) === '17') sendReminders(repo).catch(console.error); }, 30 * 60e3); // ~5pm ET daily; reminder_sent prevents doubles
}
