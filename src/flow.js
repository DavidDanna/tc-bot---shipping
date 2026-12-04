// Conversation engine: (repo, incoming) -> [outgoing messages]. Pure of transport so the simulator/tests drive it.
const W = require('./wa');
const cfg = require('./config');
const { ymd } = require('./store');
const FINAL = 'Final price is confirmed at pickup.';
const money = (n) => '$' + Math.round(n);
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pretty = (s) => { const [y, m, d] = s.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, d, 12)); return `${DOW[dt.getUTCDay()]} ${MON[m - 1]} ${d}`; };
const first = (n) => (n || '').trim().split(/\s+/)[0];

function cartLines(cat, cart, city) {
  let total = 0; const lines = [];
  for (const [id, q] of Object.entries(cart)) { const it = cat.items.find(i => i.id === id); if (!it) continue; const p = (it.price[city] ?? it.price.Accra) * q; total += p; lines.push(`${it.emoji} ${q} × ${it.label}${city ? ' — ' + money(p) : ''}`); }
  return { lines, total };
}

async function menu(repo, from, name, greet = true) {
  const past = await repo.bookingsFor(from);
  const rows = [{ id: 'm_book', title: '📦 Book a pickup', description: 'We come to your home' }];
  if (past.length) rows.push({ id: 'm_same', title: '🔁 Same as last time', description: 'Repeat your last shipment' });
  rows.push({ id: 'm_price', title: '💵 Get a price', description: 'Barrels, boxes, bags, TVs' },
    { id: 'm_track', title: '📍 Track my shipment', description: 'Where is my barrel?' },
    { id: 'm_talk', title: '📞 Talk to someone', description: 'Call me or send a voice note' });
  const hi = greet ? (past.length && name ? `Welcome back, ${first(name)}! 👋\n` : `Hello${name ? ' ' + first(name) : ''}! 👋 Welcome to Transcontinental Shipping & Trading.\n`) : '';
  return [W.list(`${hi}What would you like to do? Tap the button below.`, 'Tap to choose', rows, { header: 'Transcontinental 🇺🇸➡️🇬🇭', footer: 'Reliable, Safe, On Time' })];
}

async function itemsList(repo, s) {
  const cat = await repo.catalog();
  const rows = cat.items.map(i => ({ id: 'it_' + i.id, title: `${i.emoji} ${i.label}`.slice(0, 24), description: `From ${money(Math.min(...Object.values(i.price)))}` }));
  rows.push({ id: 'it_photo', title: '📷 Not sure? Send photo', description: 'Snap your things, we tell you the size and price' });
  if (Object.keys(s.cart).length || s.photo) rows.push({ id: 'it_done', title: '✅ Done adding', description: 'Go to the next step' });
  const { lines } = cartLines(cat, s.cart);
  return [W.list(`${lines.length ? 'So far:\n' + lines.join('\n') + '\n\n' : ''}What are you sending? Tap one item at a time.`, 'Choose item', rows, { section: 'Items' })];
}

async function cityList() {
  const rows = ['Accra', 'Kumasi', 'Takoradi', 'Tamale'].map(c => ({ id: 'city_' + c, title: c }));
  rows.push({ id: 'city_Other', title: 'Other town', description: 'We will call to confirm delivery' });
  return rows;
}

async function containerList(repo) {
  const cs = (await repo.openContainers()).slice(0, 10);
  if (!cs.length) return [W.text('No container is open for booking right now. We will message you when the next one opens. 🙏'), ...(await menu(repo, null, null, false))];
  const rows = cs.map(c => ({ id: 'ct_' + c.id, title: c.name.slice(0, 24),
    description: `Ships ${pretty(c.departure_date)} to ${c.port} · ${c.pct}% full · pickup by ${pretty(c.cutoff_date)}${c.real ? '' : ' · EXAMPLE'}`.slice(0, 72) }));
  return [W.list('Which ship should your things go on? 🚢', 'Choose ship', rows, { section: 'Open containers' })];
}

function pickupDays(repo, c) {
  const out = []; const d = new Date(repo.now()); d.setUTCHours(12);
  for (let i = 1; out.length < 7 && i < 60; i++) { const x = new Date(d.getTime() + i * 864e5); const s = ymd(x); if (s > c.cutoff_date) break; if (x.getUTCDay() !== 0) out.push(s); }
  return out;
}

async function confirmMsg(repo, s) {
  const cat = await repo.catalog(); const { lines, total } = cartLines(cat, s.cart, s.city);
  const c = (await repo.containers()).find(x => x.id === s.container);
  const body = [`Please check:`, ...(lines.length ? lines : []), ...(s.photo ? ['📷 Items from your photo (we will price them)'] : []),
    lines.length ? `Estimate: ${money(total)}${s.photo ? ' + photo items' : ''}` : 'Estimate: after we review your photo',
    `🇬🇭 To: ${s.city}`, `🚢 ${c ? c.name : s.container}`, `🚚 Pickup: ${pretty(s.date)}, 9am–6pm`, `🏠 ${s.address}`, '', FINAL].join('\n');
  s.total = total;
  return [W.buttons(body, [{ id: 'cf_yes', title: '✅ Confirm' }, { id: 'cf_change', title: '✏️ Start over' }, { id: 'm_talk', title: '📞 Talk to someone' }])];
}

async function track(repo, code) {
  const b = await repo.booking(code);
  if (!b) return [W.text(`I could not find ${code.toUpperCase()}. Please check the code, or tap Talk to someone.`)];
  const ev = (await repo.eventsFor(b.code, b.container_id)).sort((a, c) => a.timestamp < c.timestamp ? -1 : 1);
  const steps = ['Booked', 'Picked up', 'At warehouse', 'Container loaded', 'Departed US', 'Arrived Tema', 'Cleared customs', 'Ready for delivery/pickup', 'Delivered'];
  const done = new Set(ev.map(e => e.status)); const last = ev.length ? ev[ev.length - 1].status : b.current_status;
  const lines = steps.map(st => `${done.has(st) ? '✅' : '⬜'} ${st}`);
  return [W.text(`📍 ${b.code} — now: *${last}*\n\n${lines.join('\n')}\n\nPickup ${pretty(b.pickup_date)} · to ${b.receiver_city}`)];
}

// incoming: {from, name, type:'text'|'button'|'image'|'audio'|'location', text, id (reply id), mediaId, location}
async function handle(repo, inc) {
  const { from } = inc; const s = repo.getSession(from); const out = [];
  let cust = await repo.customer(from);
  if (!cust) { await repo.upsertCustomer({ phone: from, name: inc.name || '' }); cust = await repo.customer(from); }
  else if (inc.name && !cust.name) await repo.upsertCustomer({ phone: from, name: inc.name });
  const name = cust.name || inc.name;
  const save = () => repo.saveSession(from, s);
  const txt = (inc.text || '').trim();
  const id = inc.id || '';

  // Global: voice notes always go to a human.
  if (inc.type === 'audio') {
    await repo.addHandoff({ customer_phone: from, customer_name: name, kind: 'voice note', media_id: inc.mediaId });
    return [W.text(`🎤 Thank you${name ? ', ' + first(name) : ''}! We got your voice note. Someone from Transcontinental will reply or call you soon.\nOr call us: ${cfg.shipperPhone}`)];
  }
  // Global: tracking code typed anywhere
  const code = txt.match(/GH-?\s?(\d{4})/i);
  if (code && s.step !== 'address') { s.step = 'start'; save(); return track(repo, 'GH-' + code[1]); }
  // Global: greeting / menu words reset
  if (inc.type === 'text' && /^(hi|hello|hey|menu|start|good (morning|afternoon|evening)|0)\b/i.test(txt) && s.step !== 'address' || s.step === 'start' && !id && inc.type !== 'image') {
    Object.assign(s, { step: 'menu', cart: {} }); save(); return menu(repo, from, name);
  }

  // Images: photo estimate (any step)
  if (inc.type === 'image') {
    await repo.addPhoto({ customer_phone: from, media_id: inc.mediaId });
    s.photo = true; if (s.step === 'start' || s.step === 'menu') s.step = 'items'; save();
    return [W.buttons(`Got it 👍 Checking your items… We will send you the size and price in about 1 hour.\n${FINAL}`,
      [{ id: 'ph_more', title: '📷 Send another' }, { id: 'it_done', title: '➡️ Continue booking' }, { id: 'm_menu', title: '🏠 Main menu' }])];
  }

  switch (id.split('_')[0] + '_') {
    case 'm_': {
      if (id === 'm_menu') { s.step = 'menu'; save(); return menu(repo, from, name, false); }
      if (id === 'm_book') { Object.assign(s, { step: 'items', cart: {}, photo: false, flow: 'book' }); save(); return itemsList(repo, s); }
      if (id === 'm_price') { Object.assign(s, { step: 'price_city' }); save(); return [W.list('Price to which city in Ghana?', 'Choose city', await cityList(), { section: 'Ghana' })]; }
      if (id === 'm_track') {
        const bs = (await repo.bookingsFor(from)).slice(0, 10); s.step = 'track'; save();
        if (!bs.length) return [W.text('Please type your booking code, like GH-1042.')];
        return [W.list('Which shipment?', 'Choose shipment', bs.map(b => ({ id: 'tr_' + b.code, title: b.code, description: `Pickup ${pretty(b.pickup_date)} · ${b.receiver_city} · ${b.current_status}` })), { footer: 'Or type a code like GH-1042' })];
      }
      if (id === 'm_talk') { s.step = 'talk'; save(); return [W.buttons(`How should we reach you?\nYou can also send a 🎤 voice note any time, or call ${cfg.shipperPhone}.`, [{ id: 'tk_call', title: '📞 Call me' }, { id: 'tk_voice', title: '🎤 Voice note' }, { id: 'm_menu', title: '🏠 Main menu' }])]; }
      if (id === 'm_same') {
        const last = (await repo.bookingsFor(from))[0]; if (!last) return menu(repo, from, name, false);
        const items = await repo.itemsFor(last.code); s.cart = Object.fromEntries(items.map(i => [i.type, +i.qty]));
        Object.assign(s, { step: 'container', city: last.receiver_city, address: last.pickup_address, receiver_id: last.receiver_id, photo: false, flow: 'same' }); save();
        const cat = await repo.catalog();
        return [W.text(`🔁 Same as last time:\n${cartLines(cat, s.cart, s.city).lines.join('\n')}\nTo: ${s.city}\nFrom: ${s.address}`), ...(await containerList(repo))];
      }
      break;
    }
    case 'tk_': {
      if (id === 'tk_call') { await repo.addHandoff({ customer_phone: from, customer_name: name, kind: 'call me' }); s.step = 'menu'; save(); return [W.text(`📞 OK! Someone will call you on this number soon (business hours).\nTranscontinental: ${cfg.shipperPhone}`)]; }
      if (id === 'tk_voice') return [W.text('🎤 Press and hold the microphone button and talk. Let go to send.')];
      break;
    }
    case 'tr_': s.step = 'menu'; save(); return track(repo, id.slice(3));
    case 'it_': {
      if (id === 'it_photo') { s.step = 'items'; save(); return [W.text('📷 Tap the camera (📎 or 📷) and take a photo of everything you want to send. Put a chair or a barrel next to it so we can see the size.')]; }
      if (id === 'it_done') {
        if (!Object.keys(s.cart).length && !s.photo) return itemsList(repo, s);
        s.step = 'city'; save(); return [W.list('Where in Ghana is it going? 🇬🇭', 'Choose city', await cityList(), { section: 'Ghana' })];
      }
      const cat = await repo.catalog(); const it = cat.items.find(i => 'it_' + i.id === id); if (!it) break;
      s.pending = it.id; s.step = 'qty'; save();
      return [W.image(it.img, `${it.emoji} ${it.label}`), W.buttons(`How many ${it.label.toLowerCase()}${/x$|s$/.test(it.label) ? 'es' : 's'}?\n(For more than 3, type the number.)`, [{ id: 'q_1', title: '1' }, { id: 'q_2', title: '2' }, { id: 'q_3', title: '3' }])];
    }
    case 'q_': return addQty(+id.slice(2));
    case 'ad_': {
      if (id === 'ad_more') { s.step = 'items'; save(); return itemsList(repo, s); }
      if (id === 'ad_photo') { s.step = 'items'; save(); return [W.text('📷 Take a photo of your things and send it here.')]; }
      break;
    }
    case 'ph_': return [W.text('📷 Send the next photo.')];
    case 'city_': {
      const city = id.slice(5);
      if (s.step === 'price_city') {
        const cat = await repo.catalog(); s.step = 'menu'; save();
        return [W.image('barrel.jpg', `Prices to ${city}`), W.text(`💵 Prices to ${city === 'Other' ? 'other towns' : city}:\n${cat.items.map(i => `${i.emoji} ${i.label}: ${money(i.price[city] ?? i.price.Other)}`).join('\n')}\n\n${FINAL}`),
          W.buttons('Ready to book?', [{ id: 'm_book', title: '📦 Book a pickup' }, { id: 'it_photo', title: '📷 Send a photo' }, { id: 'm_menu', title: '🏠 Main menu' }])];
      }
      s.city = city; s.step = 'container'; save(); return containerList(repo);
    }
    case 'ct_': {
      const c = (await repo.openContainers()).find(x => 'ct_' + x.id === id); if (!c) return containerList(repo);
      s.container = c.id; s.step = 'day'; save();
      const days = pickupDays(repo, c); if (!days.length) return [W.text('Sorry, pickups for that ship are closed. Please choose another.'), ...(await containerList(repo))];
      return [W.list(`Pickup day? 🚚 (last day: ${pretty(c.cutoff_date)})`, 'Choose day', days.map(d => ({ id: 'dy_' + d, title: pretty(d), description: 'Between 9am and 6pm, we call before we come' })), { section: 'Pickup days' })];
    }
    case 'dy_': {
      s.date = id.slice(3); save();
      if (s.address) { s.step = 'addr_same'; save(); return [W.buttons(`Pick up from the same address?\n🏠 ${s.address}`, [{ id: 'as_yes', title: '✅ Same address' }, { id: 'as_new', title: '🏠 New address' }])]; }
      s.step = 'address'; save(); return [W.text('🏠 What is the pickup address? Type it, or tap 📎 → Location to share where you are.')];
    }
    case 'as_': {
      if (id === 'as_yes') { s.step = 'confirm'; save(); return confirmMsg(repo, s); }
      s.step = 'address'; save(); return [W.text('🏠 Type the new pickup address, or share your location (📎 → Location).')];
    }
    case 'cf_': {
      if (id === 'cf_change') { Object.assign(s, { step: 'items', cart: {}, photo: false, address: cust.default_address || '' }); save(); return itemsList(repo, s); }
      if (s.step !== 'confirm' || !s.address || !s.city || !s.container || !s.date || (!Object.keys(s.cart || {}).length && !s.photo)) {
        Object.assign(s, { step: 'menu', cart: {}, photo: false }); save();
        return [W.text('Sorry, that booking has expired or was already confirmed. 🙏 Let\'s start again. Your existing bookings are safe.'), ...(await menu(repo, from, name, false))];
      }
      const zip = (s.address.match(/\b(\d{5})\b/) || [])[1] || '';
      const codeNew = await repo.createBooking({ customer_phone: from, customer_name: name, receiver_city: s.city, receiver_id: s.receiver_id || '', pickup_address: s.address, zip,
        route_zone: zip.slice(0, 3), pickup_date: s.date, pickup_window: '9am-6pm', quoted_total: s.total || 0, container_id: s.container, has_photo_estimate: s.photo ? 'y' : '' }, s.cart);
      if (s.photo) { const pe = (await repo.db.all('photo_estimates')).filter(p => p.customer_phone === from && !p.booking_code); for (const p of pe) await repo.db.update('photo_estimates', 'id', p.id, { booking_code: codeNew }); }
      await repo.upsertCustomer({ phone: from, default_address: s.address, zip });
      Object.assign(s, { step: 'menu', cart: {}, photo: false }); save();
      return [W.text(`🎉 Booked! Your code is *${codeNew}*\n🚚 Pickup ${pretty(s.date)}, 9am–6pm. We will remind you the day before.\n${FINAL}\n\nTo check your shipment any time, send ${codeNew}.\nThank you for choosing Transcontinental! 🇬🇭`)];
    }
  }

  // Free text by step
  if (s.step === 'qty' && /^\d{1,2}$/.test(txt) && +txt > 0) return addQty(+txt);
  if (s.step === 'address' && (txt.length > 5 || inc.type === 'location')) {
    s.address = inc.type === 'location' ? (inc.location.address || `📍 ${inc.location.latitude},${inc.location.longitude}`) : txt; s.step = 'confirm'; save(); return confirmMsg(repo, s);
  }
  if (s.step === 'track' && txt) return [W.text('Please type the code like GH-1042.')];
  // Anything else: gentle fallback
  out.push(W.text('Sorry, I did not understand. 🙏 Please tap a button, or send a 🎤 voice note and a person will help.'));
  return out.concat(await menu(repo, from, name, false));

  async function addQty(n) {
    if (!s.pending) return itemsList(repo, s);
    s.cart[s.pending] = (s.cart[s.pending] || 0) + n; s.pending = null; s.step = 'added'; save();
    const cat = await repo.catalog();
    return [W.buttons(`Added ✅\n${cartLines(cat, s.cart).lines.join('\n')}\n\nAnything else?`, [{ id: 'ad_more', title: '➕ Add another item' }, { id: 'it_done', title: '✅ That is all' }, { id: 'ad_photo', title: '📷 Send a photo' }])];
  }
}

// Webhook payload -> list of normalized incoming messages
function parseWebhook(body) {
  const out = [];
  for (const e of body.entry || []) for (const ch of e.changes || []) {
    const v = ch.value || {}; const names = Object.fromEntries((v.contacts || []).map(c => [c.wa_id, c.profile?.name]));
    for (const m of v.messages || []) {
      const base = { from: m.from, name: names[m.from], msgId: m.id };
      if (m.type === 'text') out.push({ ...base, type: 'text', text: m.text.body });
      else if (m.type === 'interactive') { const r = m.interactive.button_reply || m.interactive.list_reply; out.push({ ...base, type: 'button', id: r.id, text: r.title }); }
      else if (m.type === 'reaction') continue; // 👍 etc: no reply
      else if (m.type === 'button') out.push({ ...base, type: 'text', text: m.button.text });
      else if (m.type === 'image') out.push({ ...base, type: 'image', mediaId: m.image.id });
      else if (m.type === 'audio') out.push({ ...base, type: 'audio', mediaId: m.audio.id });
      else if (m.type === 'location') out.push({ ...base, type: 'location', location: m.location });
      else out.push({ ...base, type: 'text', text: '' });
    }
  }
  return out;
}
module.exports = { handle, parseWebhook, pretty, track, FINAL };
