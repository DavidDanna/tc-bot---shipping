# Getting the bot on WhatsApp: step by step for David

Time: about 30–45 minutes for the test version. It's free: Meta's test number costs nothing, and you can message up to 5 of your own verified phones.
*Meta changes its screens often, so button names below may be slightly different. If something doesn't match, look for the closest wording.*

## Part 1: Meta developer account (10 min)
1. On a computer, go to **https://developers.facebook.com** and log in with your Facebook account.
2. Click **Get Started** (top right). Accept the terms, verify your phone number with the code Meta texts you, and pick "Developer" as your role.

## Part 2: Create the app and get the test number (10 min)
1. Go to **My Apps → Create App**.
2. Use case: choose **"Connect with customers through WhatsApp"** (or Type: **Business** on older screens). Click Next.
3. App name: `TC Booking Bot`. Your email. Business portfolio: create one called "C Sharp" (Transcontinental's real business gets connected later). Click **Create app**.
4. In the left menu, open **WhatsApp → API Setup**. You'll see:
   - **Temporary access token** → this is `WHATSAPP_TOKEN` (**it expires in 24 hours**; see Part 6 for a permanent one)
   - **Test number** ("From") and its **Phone number ID** → `PHONE_NUMBER_ID`
5. Under **"To"**, click **Manage phone number list → Add phone number**. Enter your own cell, then type in the code WhatsApp sends you. Your phone is now a test customer.
6. Click **Send message** on that page. A "Hello World" message should arrive on your WhatsApp. That proves the account works.
7. Left menu: **App settings → Basic → App secret → Show** → this is `APP_SECRET`.

## Part 3: Put the keys in the bot
In `tc-bot`, copy `.env.example` to `.env` and fill in `WHATSAPP_TOKEN`, `PHONE_NUMBER_ID`, `APP_SECRET`. Set `VERIFY_TOKEN` to any made-up word (for example `tc-barrel-2026`) and set `ADMIN_PASSWORD`.

## Part 4: Give the bot a public web address (pick ONE)
Meta must be able to reach the bot over the internet using https.

**A. Quick test from your laptop (free, temporary): Cloudflare quick tunnel**
1. Install Node 18+ and `cloudflared` (https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/).
2. Terminal 1: `npm start`
3. Terminal 2: `cloudflared tunnel --url http://localhost:3000`. It prints an address like `https://random-words.trycloudflare.com`.
4. Put that address in `.env` as `PUBLIC_BASE_URL` (so item photos load), then restart `npm start`.
The address changes every time you restart the tunnel, and it only works while your laptop is on.

**B. Always-on: Render (about $7/month for a server that doesn't sleep)**
1. Put the `tc-bot` folder in a private GitHub repo.
2. At https://render.com → **New → Blueprint** → pick the repo (it reads `render.yaml`). Enter the secret values when it asks. The persistent disk keeps bookings across restarts.
3. Your address will be `https://tc-bot-XXXX.onrender.com`. Set `PUBLIC_BASE_URL` to it.
The free Render plan sleeps after 15 minutes idle, so Meta's first message can time out. Use a paid plan for real customers.

## Part 5: Connect the webhook (5 min)
1. developers.facebook.com → your app → **WhatsApp → Configuration → Webhook → Edit**.
2. Callback URL: `https://YOUR-ADDRESS/webhook`. Verify token: the same word as `VERIFY_TOKEN`. Click **Verify and save**. (If it fails: check that the bot is running, the address is right, and the word matches exactly.)
3. Under **Webhook fields**, click **Manage** and **Subscribe** to **messages**.
4. From your phone, send **Hi** to the test number. The menu should appear. 🎉
5. Dashboard: `https://YOUR-ADDRESS/admin` (any username, password = `ADMIN_PASSWORD`).

## Part 6: Permanent token (so it doesn't stop after 24 hours)
business.facebook.com → **Settings → Users → System users → Add** (Admin) → **Assign assets** → your app (Full control) → **Generate new token**, choosing permissions `whatsapp_business_messaging` and `whatsapp_business_management`. Put it in `WHATSAPP_TOKEN`.

## Part 7: Going live for Transcontinental (after they sign)
Do this with the owner present. It needs their documents and access to their phone.
1. **Business verification:** Business Settings → Security Center → Start verification. You'll need the legal business name, address, phone, website or registration documents. It takes about 2 days to 2 weeks.
2. **Phone number:** add their number under WhatsApp → API Setup → Add phone number. Display name "Transcontinental Shipping & Trading" (Meta reviews it). **That number can't stay on the regular WhatsApp/WhatsApp Business phone app at the same time** unless the "coexistence" option is offered. A second number for the bot is the safest choice.
3. **Payment method:** WhatsApp Manager → Settings → Payment methods (for per-message fees).
4. **Templates:** submit the 2 in TEMPLATES.md and wait for "Active".
5. Load their real prices and container dates (`data/*.json` or the Sheet), remove the EXAMPLE containers, and test with 5–10 regular customers.

## Not verified
- These steps follow Meta's current documented flow, but nothing was clicked through on a live account. Screen names may differ.
- Per-message prices for +1 (US) and +233 (Ghana) numbers: check https://developers.facebook.com/docs/whatsapp/pricing before quoting.
- Render plan prices and cloudflared install steps: check their sites.
