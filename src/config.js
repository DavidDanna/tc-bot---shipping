const fs = require('fs'), path = require('path');
const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*(#.*)?$/); if (!m || process.env[m[1]] !== undefined) continue;
  let v = m[2]; if (/^".*"$/.test(v)) v = v.slice(1, -1).replace(/\\n/g, '\n'); process.env[m[1]] = v;
}
const e = process.env;
module.exports = {
  token: e.WHATSAPP_TOKEN || '', phoneNumberId: e.PHONE_NUMBER_ID || '', verifyToken: e.VERIFY_TOKEN || '',
  appSecret: e.APP_SECRET || '', graph: e.GRAPH_VERSION || 'v21.0', port: +(e.PORT || 3000),
  baseUrl: (e.PUBLIC_BASE_URL || '').replace(/\/$/, ''), shipperPhone: e.SHIPPER_PHONE || "+1 240-486-0094",
  adminPassword: e.ADMIN_PASSWORD || 'change-me', store: e.STORE || 'json',
  sheetId: e.GOOGLE_SHEET_ID, saEmail: e.GOOGLE_SERVICE_ACCOUNT_EMAIL, saKey: e.GOOGLE_PRIVATE_KEY,
  tplStatus: e.TPL_CONTAINER_STATUS || 'container_status_update', tplReminder: e.TPL_PICKUP_REMINDER || 'pickup_reminder',
  tplLang: e.TEMPLATE_LANG || 'en_US', dryRun: !!e.DRY_RUN || !e.WHATSAPP_TOKEN,
  dataDir: e.DATA_DIR || path.join(__dirname, '..', 'data'),
};
