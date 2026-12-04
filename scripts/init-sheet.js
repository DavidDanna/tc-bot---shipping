// One-time: create all tabs + header rows in the Google Sheet (STORE=sheets env vars required).
const cfg = require('../src/config'); const { SheetsStore } = require('../src/store/sheets');
new SheetsStore({ sheetId: cfg.sheetId, email: cfg.saEmail, key: cfg.saKey }).ensureTabs().then(a => console.log('Tabs ready. Added:', a)).catch(e => { console.error(e.message); process.exit(1); });
