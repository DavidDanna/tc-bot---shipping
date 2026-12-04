// Repository on top of a pluggable adapter. Rates/containers: from the store's tabs if filled, else data/*.json.
const fs = require('fs'), path = require('path');
const cfg = require('../config');
const JsonStore = require('./json');
function makeAdapter() {
  if (cfg.store === 'sheets') { const { SheetsStore } = require('./sheets'); return new SheetsStore({ sheetId: cfg.sheetId, email: cfg.saEmail, key: cfg.saKey }); }
  return new JsonStore(path.join(cfg.dataDir, 'store.json'));
}
const ITEM_UNITS = { barrel: 1, large: 0.8, medium: 0.5, small: 0.3, bag: 0.4, tv: 0.6 }; // barrel-equivalents for container fill
class Repo {
  constructor(adapter = makeAdapter(), dataDir = path.join(__dirname, '..', '..', 'data')) { this.db = adapter; this.dataDir = dataDir; this.sessions = new Map(); }
  _file(n) { return JSON.parse(fs.readFileSync(path.join(this.dataDir, n), 'utf8')); }
  now() { return new Date(); }
  async catalog() { // {items:[{id,label,emoji,img,price:{city:n}}], cities}
    const base = this._file('rates.json'); const rows = await this.db.all('rates').catch(() => []);
    for (const r of rows) { const it = base.items.find(i => i.id === r.item_type); if (it && r.price !== '') it.price[r.destination_city] = +r.price; }
    return base;
  }
  async containers() {
    let rows = await this.db.all('containers').catch(() => []);
    if (!rows.length) rows = this._file('containers.json').containers;
    const bookings = await this.db.all('bookings'), items = await this.db.all('items');
    return rows.map(c => {
      const codes = new Set(bookings.filter(b => b.container_id === c.id && b.current_status !== 'Cancelled').map(b => b.code));
      const used = items.filter(i => codes.has(i.booking_code)).reduce((s, i) => s + (ITEM_UNITS[i.type] || 0.5) * +i.qty, 0);
      return { ...c, real: c.real === true || c.real === 'TRUE' || c.real === 'true', capacity: +c.capacity, used, pct: Math.min(100, Math.round(100 * used / (+c.capacity || 1))) };
    });
  }
  async openContainers() {
    const today = ymd(this.now());
    return (await this.containers()).filter(c => c.status === 'open' && c.cutoff_date >= today && c.pct < 100);
  }
  getSession(p) { return this.sessions.get(p) || { step: 'start', cart: {} }; }
  saveSession(p, s) { this.sessions.set(p, s); }
  async customer(p) { return (await this.db.all('customers')).find(c => c.phone === p) || null; }
  async upsertCustomer(c) { return (await this.customer(c.phone)) ? this.db.update('customers', 'phone', c.phone, c) : this.db.insert('customers', { created_at: this.now().toISOString(), ...c }); }
  async bookingsFor(p) { return (await this.db.all('bookings')).filter(b => b.customer_phone === p).sort((a, b) => a.created_at < b.created_at ? 1 : -1); }
  async booking(code) { return (await this.db.all('bookings')).find(b => b.code.toUpperCase() === code.toUpperCase()) || null; }
  async itemsFor(code) { return (await this.db.all('items')).filter(i => i.booking_code === code); }
  async eventsFor(code, containerId) { return (await this.db.all('status_events')).filter(e => e.booking_code === code || (containerId && e.container_id === containerId && !e.booking_code)); }
  async newCode() { const used = new Set((await this.db.all('bookings')).map(b => b.code)); let n; do { n = 'GH-' + (1000 + Math.floor(Math.random() * 9000)); } while (used.has(n)); return n; }
  async createBooking(b, cart) {
    const code = await this.newCode(); const t = this.now().toISOString();
    await this.db.insert('bookings', { code, payment_status: 'unpaid', paid_amount: 0, current_status: 'Booked', reminder_sent: '', created_at: t, ...b });
    let i = 0; for (const [type, qty] of Object.entries(cart)) await this.db.insert('items', { id: `${code}-${++i}`, booking_code: code, type, qty });
    await this.db.insert('status_events', { id: `${code}-0`, booking_code: code, container_id: b.container_id, status: 'Booked', timestamp: t, sent_to_customer: 'y' });
    return code;
  }
  async addPhoto(e) { const id = 'PE-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); await this.db.insert('photo_estimates', { id, status: 'pending', source: 'manual', created_at: this.now().toISOString(), ...e }); return id; }
  async addHandoff(h) { const id = 'H-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); await this.db.insert('handoffs', { id, status: 'open', created_at: this.now().toISOString(), ...h }); return id; }
}
const ymd = (d) => d.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); // YYYY-MM-DD in ET
module.exports = { Repo, ymd, ITEM_UNITS };
