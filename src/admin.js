// Shipper actions used by the dashboard (and tests).
const W = require('./wa'); const cfg = require('./config'); const { FINAL, pretty } = require('./flow');
const STATUSES = ['Picked up', 'At warehouse', 'Container loaded', 'Departed US', 'Arrived Tema', 'Cleared customs', 'Ready for delivery/pickup', 'Delivered'];
async function approveEstimate(repo, id, itemsText, total, reviewer = 'shipper') {
  const pe = (await repo.db.all('photo_estimates')).find(p => p.id === id); if (!pe) throw new Error('not found');
  await repo.db.update('photo_estimates', 'id', id, { suggested_items: itemsText, suggested_total: total, status: itemsText !== pe.suggested_items && pe.suggested_items ? 'edited' : 'approved', reviewed_by: reviewer, reviewed_at: repo.now().toISOString() });
  if (pe.booking_code) await repo.db.update('bookings', 'code', pe.booking_code, { quoted_total: (+((await repo.booking(pe.booking_code)) || {}).quoted_total || 0) + +total });
  // Customer-initiated chat: free-form reply is fine inside the 24h window (shipper should review within ~1h).
  return W.send(pe.customer_phone, W.text(`📷 Your photo estimate${pe.booking_code ? ' for ' + pe.booking_code : ''}:\n${itemsText}\nEstimate: $${total}\n\n${FINAL}`));
}
async function containerStatus(repo, containerId, status, note = '') {
  const t = repo.now().toISOString(); const bs = (await repo.db.all('bookings')).filter(b => b.container_id === containerId && b.current_status !== 'Cancelled');
  await repo.db.insert('status_events', { id: `${containerId}-${Date.now()}`, booking_code: '', container_id: containerId, status, timestamp: t, note, sent_to_customer: 'y' });
  const sent = [];
  for (const b of bs) {
    await repo.db.update('bookings', 'code', b.code, { current_status: status });
    await repo.db.insert('status_events', { id: `${b.code}-${Date.now()}-${sent.length}`, booking_code: b.code, container_id: containerId, status, timestamp: t, note, sent_to_customer: 'y' });
    // Template body: "Hello {{1}}, update on your shipment {{2}}: {{3}}. {{4}}"  (outside 24h window -> must be a template)
    await W.send(b.customer_phone, W.template(cfg.tplStatus, [b.customer_name || 'customer', b.code, status, note || 'Reply TRACK any time to see all steps.']));
    sent.push(b.code);
  }
  return sent;
}
async function setBookingStatus(repo, code, status) {
  const b = await repo.booking(code); if (!b) throw new Error('not found');
  await repo.db.update('bookings', 'code', code, { current_status: status });
  await repo.db.insert('status_events', { id: `${code}-${Date.now()}`, booking_code: code, container_id: b.container_id, status, timestamp: repo.now().toISOString(), sent_to_customer: '' });
}
module.exports = { approveEstimate, containerStatus, setBookingStatus, STATUSES, pretty };
