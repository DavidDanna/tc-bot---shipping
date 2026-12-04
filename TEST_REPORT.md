# tc-bot effectiveness test: Oct 27, 2026 (ET)

**What I ran:** Node 20.19 on the box. There are no npm dependencies. I ran everything in DRY_RUN with mocked Meta webhooks sent to the real HTTP server (`test-harness/run.js`), plus direct flow probes. No real numbers were messaged, no Meta credentials were used, and nothing was deployed.

## What the system is
It's a WhatsApp Cloud API booking bot for Transcontinental Shipping & Trading. US diaspora customers use it to book barrel and box pickups to Ghana. It's tap-driven (lists and buttons). The flows are: book (item, qty, city, container, pickup day, address, confirm, code GH-xxxx), "same as last time", price list per Ghana city, tracking by code, and talk to someone (call-me or voice note going to the dashboard). There's also a photo estimate queue. `/admin` is a dashboard that shows handoffs, estimates, pickups by ZIP, and container fill with a "send status to all" template broadcast. It sends a day-before reminder template. Storage is a JSON file or Google Sheets. It deploys to Render (starter plan with a 1 GB disk). `shipghana/` and `shipghana-tc/` are static HTML mockups plus PLAN.md, the design and Meta pricing plan, not runnable code.

## Results
- `npm test`: **11/11 pass**. `npm run sim`: full scripted demo runs cleanly.
- Harness plus probes: **23 pass / 9 fail of 32 checks** (harness output was hand-corrected for 3 checks it got wrong; see below).
- Latency (local, webhook to reply): **p50 33 ms, p95 69 ms, max 1.06 s** over 468 messages. **40 users booking at the same time: 40/40 in 0.52 s**, with unique codes and no cross-talk.
- Payload: about 500 B per message. Item images are 7 to 13 KB (logo 75 KB), which is good for low bandwidth.

### Passed
Webhook verify handshake. Bad verify token rejected (403). Unsigned or bad-signature POST rejected (401). Malformed JSON doesn't crash the server. Read/delivery status webhooks are ignored. Admin requires a password and loads with it. Happy-path booking works from +1 (US), +233 (Ghana), and +234 (Nigeria) numbers, including "Other town". Meta retries are deduped. Typed codes are found even in lowercase inside a sentence. Unknown codes are handled. A new user's gibberish gets the menu. A typed qty (5) works. Qty 200 gets a fallback. Stickers get a reply. Unknown interactive types don't break later messages. 40-user concurrency works. Booking codes are unique. Container fill % updates. Bookings persist across a restart.

### Failed: bugs with reproduction steps
1. **CRITICAL: restart mid-chat creates a ghost booking.** Sessions are kept in memory only. Repro: start a booking up to the pickup-day list, restart the server, tap a day, type an address, tap Confirm. The result is booking GH-xxxx with **no items, city `undefined`, container `undefined`, $0**, and the customer is told "Booked!". Render restarts on every deploy, so this will happen in production.
2. **HIGH: re-tapping an old ✅ Confirm creates a duplicate booking.** Repro: complete a booking, then scroll up and tap Confirm again. A second booking is created with an empty cart (1 booking becomes 2). Fix: clear `s.date/s.container/s.address` after confirm, or require `s.step==='confirm'`.
3. **HIGH: tapping Confirm with no session crashes silently.** Repro: a new user, or anyone after a restart, taps `cf_yes` with no address in the session. You get `TypeError: s.address.match` (flow.js:178) and the customer gets no reply.
4. **MED: if a customer's first message is a photo, the photo is dropped.** Repro: a new number sends an image first. They get the menu, and no photo estimate is recorded (the `s.step==='start' && !id` condition is checked before the image handler).
5. **MED: no free-text understanding.** "I want send barrel go Accra" and "3 boxes" get "Sorry, I did not understand" plus the menu. Only exact digits work for qty.
6. **MED: English only.** The Twi greeting "Ete sen" goes to the fallback. There's no language choice, even though PLAN.md lists `language_pref (English/Twi)`. Templates are `en_US`.
7. **LOW: typing "0" at the qty step resets to the main menu** ("0" is a menu keyword) instead of saying the qty is invalid.
8. **LOW: an emoji reaction (👍) triggers "Sorry, I did not understand" plus the menu.** The harness marked this as passing by mistake.
9. **LOW: an unsupported interactive type (e.g. a Flow `nfm_reply`) throws in parseWebhook.** That message gets no reply. Later messages still work.

Other risks (not tested as failures): the dedupe set is in memory, unbounded, and lost on restart. The JSON store rewrites the whole file on every insert, which is fine for hundreds of bookings but not thousands. If `APP_SECRET` is unset, signature checks are skipped. `ADMIN_PASSWORD` defaults to `change-me`. Rates are SAMPLE/placeholders and the TC-OCT dates and capacity are placeholders. The **TC-OCT cutoff is Oct 30**, 3 days from now. The EX-* example containers are still listed.

## Multi-tenant / African-market readiness
- **Single-tenant, hard-coded.** The business name, emoji header, Ghana city list, port Tema, the `GH-` code prefix, `America/New_York` time, the 5pm ET reminder, the USD `$` format, and the "Final price" text are all in code. Onboarding a second business today means **forking and redeploying** (a new Meta number, a new Render service, and code edits).
- To make it multi-tenant: a tenant config (name, phone_number_id → tenant, cities/ports, currency and locale, timezone, code prefix, templates, language strings), `tenant_id` on every table, per-tenant admin logins, and a real database (Postgres) with persistent sessions.
- **Phones:** any E.164 `wa_id` works (+233/+234/+254 tested). Receiver Ghana phone is not collected yet.
- **Currency:** USD only, with `Math.round`. African local businesses would need GHS/NGN/KES/XOF and mobile money (MoMo/M-Pesa). Payments are Phase 2.
- **Bandwidth:** good. Messages are small and images are compressed. Lists and buttons work on basic smartphones. Voice notes are supported, which is a strong fit for this market.
- **Language:** none beyond English. An i18n string table is needed (Twi, Pidgin, Hausa, Swahili, French).

## What's needed to go live
Meta Business verification, a WhatsApp Cloud API app, a dedicated phone number (it can't stay on the phone app), display-name approval, a permanent system-user `WHATSAPP_TOKEN`, `PHONE_NUMBER_ID`, `APP_SECRET`, `VERIFY_TOKEN`, and the 2 templates approved (`container_status_update`, `pickup_reminder`; see TEMPLATES.md). Then a Render starter service with a disk, `PUBLIC_BASE_URL`, a strong `ADMIN_PASSWORD`, and optionally a Google service account plus Sheet. The shipper needs to confirm real rates and container dates, and the EX-* containers need deleting.

## Verdict
**Pilot-ready for this one shipper once bugs 1–3 are fixed** (about half a day of work: persist sessions and guard Confirm). Core flows, speed, concurrency, and security are solid. **Not yet ready as a platform for other African businesses:** it's single-tenant, English and USD only, and uses file storage. Plan on 2–4 weeks for tenant config, i18n, a database, and local payments.

## Retest: Oct 27, 2026, 6:50 PM ET (scope: US → Ghana prototype for one shipper)
**Changes (src/flow.js only, 3 small edits):**
- **Bugs 1–3:** Confirm (`cf_yes`) now requires a live session at the confirm step with a city, container, date, address, and at least one item or photo. Otherwise it resets to the menu and replies: "Sorry, that booking has expired or was already confirmed. Let's start again. Your existing bookings are safe." This stops $0/ghost bookings after a restart, stops duplicates from an old Confirm button, and means a Confirm with no session always gets a reply. Sessions are still kept in memory, so after a restart the customer starts the booking again.
- **Photo-first:** a new customer's first photo is now saved as an estimate instead of being dropped.
- **👍 reactions:** now ignored, with no "Sorry, I did not understand."

**Results:** `npm test` 11/11. Harness **30 pass / 3 fail** of 33 checks (raw 29/4; "Typed quantity 5" is a harness false fail because the item label is "Blue barrel", and probes confirm typed qty works). The 3 remaining fails are out of scope: "3 boxes" free text, qty "0" goes to the menu, free-text intent. Latency p50 32 ms / p95 67 ms; 40 concurrent bookings 40/40.
**Demo** (`node test-harness/demo-restart.js`): a US number booked 1 barrel to Accra on TC-OCT, $180, code issued. Re-tapping Confirm gave the friendly restart and no duplicate. A second booking with a server restart before Confirm gave the friendly restart. **Final store: 1 booking, 0 ghost/$0 bookings.**

**Still blocking a shipper demo:** all prices except barrel $180, large $110, and medium $75 (Accra) are placeholders. TC-OCT cutoff Oct 30, departure Oct 31, and capacity 120 are placeholders, and the cutoff is 3 days away, so only Wed–Fri pickup days show. The EX-NOV/EX-DEC example containers still appear in the list. `ADMIN_PASSWORD` must be changed from `change-me`. A live demo on a real phone needs Meta credentials plus a public URL; otherwise demo with `npm run sim` / `node scripts/simulate.js -i`.
