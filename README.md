# Transcontinental Shipping & Trading: WhatsApp booking bot (Phase 1)

Customers in the US book barrel and box pickups to Ghana by **tapping** in WhatsApp. They never have to type, except for the pickup address, which they can share as a location instead. Built for the official **WhatsApp Cloud API**. No npm packages are needed (Node 18 or newer).

## What it does
- **Main menu** (list message): Book a pickup · Same as last time (returning customers only, greeted by name) · Get a price · Track my shipment · Talk to someone
- **Booking:** pick an item (photo shown) → how many (1/2/3 buttons, or type a number) → add another / done / send a photo → Ghana city → open container (cutoff, % full; the real "Ship end of October" plus ones marked EXAMPLE) → pickup day (only days before that container's cutoff, no Sundays) → address (type it, share a location, or tap "Same address") → confirm → code **GH-xxxx**. Every price says *"Final price is confirmed at pickup."*
- **Not sure? Send a photo:** the photo goes to the dashboard queue; the shipper types items + price → the customer gets the estimate.
- **Track:** tap one of your shipments, or type a code like GH-1042 at any time.
- **Talk to someone:** "Call me" or a voice note (voice notes are accepted at any step) → appears in the dashboard's "Talk to someone" list.
- **Dashboard** `/admin` (password = `ADMIN_PASSWORD`): handoffs, photo estimates to approve, pickups by day sorted by ZIP area with a "Picked up" button, containers with fill % and **Send status to all** (sends the approved utility template to every customer in that container).
- **Day-before reminder:** the server checks around 5pm ET and sends the `pickup_reminder` template once per booking (or run `npm run reminders` from cron).
- **Security:** checks Meta's `X-Hub-Signature-256` with `APP_SECRET`; the webhook verify token is checked too; duplicate Meta retries are ignored.

## Data
- `data/rates.json`: item prices per city. **SAMPLE**: barrel $180, large box $110, and medium box $75 come from the mockup. Small box, bag, TV, and the non-Accra prices are placeholders. The shipper must confirm them.
- `data/containers.json`: `TC-OCT` is the real end-of-October loading, but its cutoff (Oct 30), departure date (Oct 31), and capacity (120 barrel-equivalents) are placeholders. `EX-*` are examples; delete them before launch.
- Storage is pluggable (`src/store`): `STORE=json` (default, `data/store.json`) or `STORE=sheets` (Google Sheet, one tab per table from PLAN.md: customers, receivers, bookings, items, containers, status_events, rates, photo_estimates, handoffs). If the Sheet's `rates`/`containers` tabs have rows, they override the JSON files, so the shipper can edit prices in the spreadsheet.
- Chat progress (sessions) is kept in memory. A restart in the middle of a chat sends the customer back to the menu.

## Run it locally (no Meta account needed)
```
cd tc-bot
npm test                 # 11 automated tests
npm run sim              # scripted demo of every flow, printed like a chat
node scripts/simulate.js -i   # play the customer yourself: type Hi, then option numbers
cp .env.example .env && npm start   # server on :3000, dashboard http://localhost:3000/admin
```
With no `WHATSAPP_TOKEN` it runs in **dry-run** mode and logs nothing to Meta.

## Go live
See **META_SETUP.md** (step by step) and **TEMPLATES.md** (the 2 templates to submit).
Google Sheets: create a Google Cloud service account, then share the Sheet with its email as Editor. Set `STORE=sheets`, `GOOGLE_SHEET_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, and `GOOGLE_PRIVATE_KEY`, then run `node scripts/init-sheet.js` once.

## Known limits / not in Phase 1
- Receiver name and Ghana phone are not collected yet (the shipper confirms them by phone). This is easy to add as one typed step.
- The "Talk to someone" handoff only creates a dashboard item. The shipper replies from WhatsApp Manager / a phone, or calls.
- Photos are downloaded to `data/photos/` (keep that private). Payments, routing, labels, and Ghana delivery confirmation are Phase 2–3.
- Live Meta and Google calls were **not** tested (no accounts); both are covered by mocked tests only.
