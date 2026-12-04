// Day-before pickup reminder. Run hourly (server does it automatically) or via cron: `node src/reminders.js`.
const W = require('./wa'); const cfg = require('./config'); const { ymd } = require('./store'); const { pretty } = require('./flow');
async function sendReminders(repo) {
  const tomorrow = ymd(new Date(repo.now().getTime() + 864e5)); const sent = [];
  for (const b of await repo.db.all('bookings')) {
    if (b.pickup_date !== tomorrow || b.reminder_sent === 'y' || b.current_status !== 'Booked') continue;
    // Template: "Hi {{1}}, reminder: we pick up your items for {{2}} tomorrow, {{3}}, between {{4}}. Please have them ready. Final price is confirmed at pickup."
    await W.send(b.customer_phone, W.template(cfg.tplReminder, [b.customer_name || 'there', b.code, pretty(b.pickup_date), b.pickup_window || '9am-6pm']));
    await repo.db.update('bookings', 'code', b.code, { reminder_sent: 'y' }); sent.push(b.code);
  }
  return sent;
}
module.exports = { sendReminders };
if (require.main === module) { const { Repo } = require('./store'); sendReminders(new Repo()).then(s => console.log('reminders sent:', s)); }
