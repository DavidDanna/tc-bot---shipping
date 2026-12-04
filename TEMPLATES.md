# Message templates to submit to Meta (WhatsApp Manager → Message templates → Create)

Category for both: **Utility**. Language: **English (US)** (`en_US`). Variables are `{{1}}`, `{{2}}`… Meta asks for a sample value for each one.
Names must match `.env` (`TPL_CONTAINER_STATUS`, `TPL_PICKUP_REMINDER`).

## 1. `container_status_update` (dashboard "Send status to all")
Body:
> Hello {{1}}, here is an update on your Transcontinental shipment {{2}}: {{3}}. {{4}}

Footer: `Reliable, Safe, On Time`
Button (Quick reply): `Track my shipment`
Samples: {{1}} Akosua · {{2}} GH-1042 · {{3}} Container loaded · {{4}} The ship leaves on October 31.

## 2. `pickup_reminder` (sent automatically the day before pickup)
Body:
> Hi {{1}}, this is a reminder that Transcontinental will pick up your items for booking {{2}} tomorrow, {{3}}, between {{4}}. Please have everything packed and ready. The final price is confirmed at pickup.

Footer: `Reliable, Safe, On Time`
Buttons (Quick reply): `I'm ready` · `Change day` · `Call me`
Samples: Kwame · GH-1042 · Wed Oct 28 · 9am-6pm

## 3. (optional, later) `photo_estimate_ready`
Only needed if the shipper reviews a photo more than 24 hours after the customer sent it (inside 24 hours the bot replies for free with normal text).
> Hi {{1}}, we looked at your photo. Our estimate is {{2}} for {{3}}. The final price is confirmed at pickup. Reply here or call +1 240-486-0094 with any questions.

Notes
- Utility templates must be about something the customer already did (a booking). No promos in them, or Meta re-classifies them as Marketing (more expensive).
- Approval is usually minutes to 1 day. Quick-reply buttons on templates come into the bot as plain text; the bot falls back to the menu, which is fine.
