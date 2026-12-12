# fixation.md

## `.env` key `SUPABASE_PROJECT-URL` broke the Supabase CLI
- **Error:** `supabase start` failed with `failed to parse environment file: .env` (`unexpected character "-" in variable name`).
- **Fix:** renamed the key to `SUPABASE_URL`, the name BUILD-BRIEF.md uses. Variable names may contain only letters, digits and underscores.

## The home page said "database: ok" while the tables did not exist
- **Error:** `/` showed `database: ok` against the real Supabase project before any migration had been applied. Netlify's own log showed the five table checks coming back `status=404`.
- **Cause:** the check used `select('id', { head: true, count: 'exact' })`. For a HEAD request supabase-js returns `error: null` even when the request failed, so a missing table looked healthy.
- **Fix:** `databaseStatus()` in `netlify/lib/db.js` now makes a normal read and also checks `status < 400`. The same HEAD pattern in `isLockedOut()` (`netlify/lib/session.js`) would have made the sign-in lock-out silently never trigger (a null count is never `>= 5`), so it now reads the rows and counts them.

## The site had no navigation and looked unfinished
- **Problem:** the first build followed the PRD screen list literally, so `/` was a bare "running" page, nothing linked anywhere, and every URL had to be typed by hand. The styling was plain boxes.
- **Fix:** added a landing page at `/`, a header (brand and navigation) and footer on every page, and a cleaner look (cards, badges, a chat window, a two-column staff list) using only the tokens in TECH-STACK.md. The status line moved to `/health`. TECH-STACK.md, IMPLEMENTATION-PLAN.md and BUILD-BRIEF.md were updated to match.

## The bot sent the booking link in reply to "Hi"
- **Problem:** the first reply to every lead carried the booking link, even for a greeting or a question the bot could answer. That is not how a real chatbot behaves.
- **Fix:** `classify()` in `netlify/lib/faq.js` works out what the lead wants: greeting, thanks, FAQ answer, booking request, or unknown. The reply in `netlify/lib/inbound.js` follows it. A greeting asks what they need, a known question is answered, and the link is sent only when the lead asks to book or the bot cannot answer. The PRD, plan and brief were changed to match.

## The design looked basic, and the design skill was installed but never used
- **Problem:** the repo had `.agents/skills/design-taste-frontend` installed (`skills-lock.json`) but it was never invoked. Pages used a hand-written stylesheet.
- **Fix:** ran the skill for the landing page (kind: service). Result: `public/index.html` built from the kit in `public/assets`, palette swap-pastels, Schibsted Grotesk served locally from `public/assets/fonts`, two stand-in photographs from Wikimedia Commons with `public/credits.html`, and `GATE: PASS`. The app pages keep `public/app.css`, rebuilt on the same palette, font and radius. `netlify/functions/index.mjs` was deleted (`/` is now the static page); `test/landing.test.mjs` reads the file. TECH-STACK.md and BUILD-BRIEF.md were updated.
- **Things the checks flagged and how they were fixed:** photographs blown up (a `sizes` attribute chose a too small file), the nav overflowing at 390px (added the phone action bar), the hero lacking a hard fact (added "under 1 minute"), a section colliding at 320px (a `--hm: 2` rule for the narrowest phones), the footer 32px too tall at 390px (`g2m`).

## "Missing or invalid environment variables: CHANNEL" after setting `CHANNEL=twilio`
- **Error:** every page showed "Something is not set up yet" and the log said `Missing or invalid environment variables: CHANNEL`.
- **Cause:** `.env` had `CHANNEL=twilio`, but `netlify/lib/env.js` only accepts `sim` until Step 10 adds the Twilio channel, so the value was rejected.
- **Fix:** set `CHANNEL=sim` in `.env` and restart `netlify dev`. Add `twilio` to `CHANNELS` in `env.js` when Step 10 is built.

## The voice agent sometimes read the WhatsApp number too fast
- **Error:** on some calls the agent said the caller's WhatsApp number in one fast run, so the caller could not follow it.
- **Cause:** the voice agent prompt is set in the Bolna dashboard, not in this repo, and it had no rule on how to speak digits.
- **Fix:** added a rule to the prompt's readback step: say each digit separately, with a pause after each digit and each group, on every call. Paste the updated prompt into the Bolna agent's instructions. The demo call page (`public/demo-call.js`) was not changed.
