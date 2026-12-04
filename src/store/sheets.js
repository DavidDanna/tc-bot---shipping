// Google Sheets adapter (service account, no SDK). One tab per table, header row = column names (see schema.js).
// Share the sheet with GOOGLE_SERVICE_ACCOUNT_EMAIL as Editor. Run `node scripts/init-sheet.js` once to create headers.
const crypto = require('crypto');
const schema = require('./schema');
const b64 = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
function makeJwt(email, key, now = Math.floor(Date.now() / 1000)) {
  const head = b64({ alg: 'RS256', typ: 'JWT' });
  const claim = b64({ iss: email, scope: 'https://www.googleapis.com/auth/spreadsheets', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const sig = crypto.sign('RSA-SHA256', Buffer.from(`${head}.${claim}`), key).toString('base64url');
  return `${head}.${claim}.${sig}`;
}
const colLetter = (n) => { let s = ''; n++; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
class SheetsStore {
  constructor({ sheetId, email, key, fetchImpl = fetch }) { this.id = sheetId; this.email = email; this.key = key; this.fetch = fetchImpl; this.tok = null; }
  async _token() {
    if (this.tok && this.tok.exp > Date.now() + 60e3) return this.tok.v;
    const r = await this.fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: makeJwt(this.email, this.key) }).toString() });
    const j = await r.json(); if (!j.access_token) throw new Error('Google auth failed: ' + JSON.stringify(j));
    this.tok = { v: j.access_token, exp: Date.now() + j.expires_in * 1000 }; return this.tok.v;
  }
  async _api(p, opt = {}) {
    const r = await this.fetch(`https://sheets.googleapis.com/v4/spreadsheets/${this.id}${p}`, { ...opt, headers: { Authorization: `Bearer ${await this._token()}`, 'Content-Type': 'application/json' } });
    const j = await r.json(); if (j.error) throw new Error('Sheets: ' + JSON.stringify(j.error)); return j;
  }
  async _rows(t) { const j = await this._api(`/values/${encodeURIComponent(t + '!A1:Z')}`); const [h = [], ...rows] = j.values || []; return { h, rows }; }
  async all(t) { const { h, rows } = await this._rows(t); return rows.map(r => Object.fromEntries(h.map((c, i) => [c, r[i] ?? '']))); }
  async insert(t, row) {
    const cols = schema[t] || Object.keys(row);
    await this._api(`/values/${encodeURIComponent(t + '!A1')}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { method: 'POST', body: JSON.stringify({ values: [cols.map(c => row[c] ?? '')] }) });
    return row;
  }
  async update(t, k, v, patch) {
    const { h, rows } = await this._rows(t); const ki = h.indexOf(k); const i = rows.findIndex(r => String(r[ki]) === String(v)); if (i < 0) return null;
    const obj = Object.fromEntries(h.map((c, j) => [c, rows[i][j] ?? ''])); Object.assign(obj, patch);
    await this._api(`/values/${encodeURIComponent(`${t}!A${i + 2}:${colLetter(h.length - 1)}${i + 2}`)}?valueInputOption=RAW`, { method: 'PUT', body: JSON.stringify({ values: [h.map(c => obj[c] ?? '')] }) });
    return obj;
  }
  async ensureTabs() {
    const meta = await this._api('?fields=sheets.properties.title'); const have = new Set(meta.sheets.map(s => s.properties.title));
    const add = Object.keys(schema).filter(t => !have.has(t));
    if (add.length) await this._api(':batchUpdate', { method: 'POST', body: JSON.stringify({ requests: add.map(title => ({ addSheet: { properties: { title } } })) }) });
    for (const t of Object.keys(schema)) await this._api(`/values/${encodeURIComponent(t + '!A1')}?valueInputOption=RAW`, { method: 'PUT', body: JSON.stringify({ values: [schema[t]] }) });
    return add;
  }
}
module.exports = { SheetsStore, makeJwt, colLetter };
