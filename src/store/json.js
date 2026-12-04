// Default local store: one JSON file. Interface: all(t), insert(t,row), update(t,keyField,key,patch)
const fs = require('fs'), path = require('path');
class JsonStore {
  constructor(file) { this.file = file; this.db = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}; }
  _save() { fs.mkdirSync(path.dirname(this.file), { recursive: true }); const tmp = this.file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(this.db, null, 1)); fs.renameSync(tmp, this.file); }
  async all(t) { return (this.db[t] || []).map(r => ({ ...r })); }
  async insert(t, row) { (this.db[t] ||= []).push({ ...row }); this._save(); return row; }
  async update(t, k, v, patch) { const r = (this.db[t] || []).find(x => String(x[k]) === String(v)); if (!r) return null; Object.assign(r, patch); this._save(); return { ...r }; }
}
module.exports = JsonStore;
