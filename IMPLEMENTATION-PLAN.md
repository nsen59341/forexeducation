# IMPLEMENTATION-PLAN.md

The order the pieces are built, and why. It uses [PRD.md](PRD.md) and [TECH-STACK.md](TECH-STACK.md) and does not repeat them. Where those two documents are silent or unclear, this plan decides, and the decision is written here.

## Sequencing risks, said first

1. **"Needs an API call" is ambiguous, and read literally it cannot be followed.** Supabase and Twilio are both API calls, and nothing can be built without a database. This plan reads the rule as four tiers, ranked by what has to be working for the thing to work:

   | Tier | Needs | What is in it |
   |---|---|---|
   | 0 | Nothing outside the code | FAQ matching, page rendering, slot generation, IST time formatting, session signing, webhook signature checking, the message-reason guard |
   | 1 | Our own database only | Leads, bookings, booking page, staff sign-in, staff leads list, Confirm, Ask to move |
   | 2 | A messaging service, but no model | Real WhatsApp through the Twilio sandbox |
   | 3 | A model | The Bolna voice agent |

   Build in tier order. Tier 0 and 1 together are everything the PRD's problem statement needs: a lead gets an answer, gets a link and books a time. They must be finished and working before anything in tier 2 or 3 is touched.

2. **The PRD lists WhatsApp and voice first.** Following the PRD's numbering builds the two least dependable features (a sandbox that lapses every 72 hours, and an AI service) before the booking that makes them worth anything. This plan reverses that. Real WhatsApp comes after the whole flow already works through the simulated chat (`CHANNEL=sim` in TECH-STACK.md).

3. **Do not deploy only at the end.** Most faults that appear on Netlify do not appear on the laptop: a missing environment variable, a function path that is not listed, a JSON file missing from the bundle, a migration that was never pushed. Left to the end they all appear at once. Step 1 deploys an empty app, and every later step ends with a deploy and a check on the real address.

4. **Do not build a staff screen before staff sign-in.** The site is public from Step 1. A staff page that exists for even one deploy without the sign-in check is a leak of every lead's details. Sign-in is Step 7 and the staff screens are Step 8. Nothing under `/staff` may be created before Step 7 except the sign-in page itself.

5. **TECH-STACK.md had a defect, now fixed.** Its message reasons were `first_reply`, `booking_link_after_yes`, `confirmed` and `ask_to_move`. Nothing allowed the app to answer the lead's second, third and fifth questions, which the PRD requires. A fifth reason, `answer`, was added to TECH-STACK.md. Both `first_reply` and `answer` may be sent only while handling a message the lead has just sent.

6. **TECH-STACK.md left the move flow undefined.** `bookings.slot_start` is UNIQUE. If a moved booking keeps its row, the old time can never be booked by anyone else. The model in this plan fixes that (see below).

## Ranking of the PRD features

| PRD feature | Needs a model? | Needs a third party? | Built in |
|---|---|---|---|
| 2. Answers to common questions | No | No | Step 3 (tier 0) |
| 4. Booking page | No | Own database | Steps 5, 6 (tier 1) |
| 5. Staff view of leads | No | Own database | Steps 7, 8 (tier 1) |
| 6. Confirm / Ask to move | No | Own database; the message to the lead goes through the channel | Step 9 (tier 1), real delivery in Step 10 |
| 1. WhatsApp auto-reply | No | Twilio for delivery only | Step 4 on the simulated chat (tier 0/1), Step 10 on real WhatsApp (tier 2) |
| 3. Voice agent | **Yes** | Bolna | Step 11 simulated (tier 0), Step 12 real (tier 3) |

## Inputs the build needs from you

The agent must not invent any of these. If one is missing when its step arrives, the agent marks the step **BLOCKED** in `BUILD-LOG.md`, builds every later step that does not depend on it, and says so at the end.

| Input | Needed by | Note |
|---|---|---|
| Netlify site connected to the repository, with `PUBLIC_BASE_URL`, `STAFF_PASSCODE`, `SESSION_SECRET` and `CHANNEL` set | Step 1 | `STAFF_PASSCODE` is 16 or more random characters. |
| Supabase project (not paused), its URL and secret key set in Netlify, and the Supabase CLI logged in and linked | Step 2 | |
| `content/faq.json`: the organisation's real questions, keywords and answers (at least 5) | Step 3 for the build, **Step 13 for the demo** | Until it arrives the agent writes entries marked `"sample": true` whose answers start with "SAMPLE:". Never invented prices or policies. |
| `content/config.json`: working hours, days of the week, slot length, days ahead, minimum notice | Step 5 | If missing, use 10:00 to 18:00 IST, Monday to Saturday, 30 minutes, 7 days ahead, 60 minutes' notice, marked as sample. |
| Twilio account SID, auth token, sandbox number, and each demo phone joined to the sandbox | Step 10 | The Twilio console's "when a message comes in" URL is set to `<PUBLIC_BASE_URL>/webhooks/whatsapp` by you. |
| Bolna: an agent with the FAQ text in its instructions, a phone number assigned to it, call summary on, a "Wants booking link" Yes/No extraction, the webhook `<PUBLIC_BASE_URL>/webhooks/voice` (completed only, header `X-Webhook-Secret`), credits, and one real sample `completed` payload from a test call | Step 12 | Without the sample payload Step 12 is blocked. The agent must not guess field names. Whether incoming calls work on a trial account is unverified; test it. |

## Working rules for the agent

1. **One step at a time, in this order.** Do not start a step until the previous step's checks pass on the deployed address.
2. **Every step ends the same way:** run the tests, push migrations (`supabase db push`) if the step added any, deploy, then repeat the step's "Demonstrable" check against `PUBLIC_BASE_URL`, not against `localhost`. Write one line to `BUILD-LOG.md`: step, what passed, anything skipped.
3. **A failing check stops the build at that step.** Do not weaken a test to pass. Do not skip ahead. If a step cannot be completed because of an input (above) or because something in these documents is impossible, write the reason in `BUILD-LOG.md` and stop that step.
4. **Do not change a decision in this plan, TECH-STACK.md or PRD.md.** If one cannot be followed, say so in `BUILD-LOG.md`. Do not substitute.
5. **"Check on a phone" means** Chrome device emulation at 360px wide for every page step, and at least once in the whole build on a real phone using mobile data (Step 13).
6. **Fail closed.** A missing or empty environment variable makes every function return the friendly error page and log the variable's name (never its value). `CHANNEL` has no default. If they are unset or not one of the allowed values, nothing starts.

## The decision that is most expensive to reverse: the data model

Everything else is code. The tables hold live lead details, and every step from 4 onward writes to them. Changing a table after Step 6 means a migration with real rows in it, and every function that touches it. Fix the model in Step 2 and do not change it afterwards. The agent must create exactly this, and may add indexes but no other columns or tables.

| Table | Columns | Rules |
|---|---|---|
| `leads` | `id` uuid primary key; `phone` text not null **unique** (E.164, for example `+919876543210`); `name` text null; `token` uuid not null **unique** default `gen_random_uuid()`; `needs_help` boolean not null default false; `first_reply_sent_at` timestamptz null; `created_at` | A lead is identified by phone number and nothing else. `token` is the only thing in lead-facing URLs. |
| `messages` | `id` uuid primary key; `lead_id` references `leads` not null; `direction` text check (`in`, `out`); `channel` text check (`whatsapp`, `sim`, `voice`); `reason` text null, check it is one of the five channel reasons and is null when `direction` is `in`; `body` text not null; `external_id` text null **unique**; `created_at` | `external_id` holds Twilio's `MessageSid`. Twilio re-sends a webhook it thinks failed, so without this the lead gets the first reply twice. |
| `bookings` | `id` uuid primary key; `lead_id` references `leads` not null **unique**; `slot_start` timestamptz **unique** (nullable); `previous_slot_start` timestamptz null; `status` text check (`booked`, `confirmed`, `move_requested`); `created_at`; `updated_at` | One booking per lead. The whole organisation has one calendar: two leads can never hold the same time, whichever staff member is free. **If more than one person takes calls at the same time, this is wrong, and changing it costs a migration. Decide now.** Moving a booking changes `slot_start` on the same row. |
| `calls` | `id` uuid primary key; `lead_id` references `leads` not null; `summary` text null; `raw` jsonb not null; `external_id` text null **unique**; `created_at` | `raw` keeps the whole payload as received. `external_id` makes a repeated webhook harmless. |
| `login_attempts` | `id` uuid primary key; `ip` text not null; `created_at` | Used only for the sign-in lock-out. |

**Rules for the moving flow, so the unique constraint works:**
- "Ask to move" sets `previous_slot_start` to the current `slot_start`, sets `slot_start` to NULL, and sets `status` to `move_requested`. It frees the time, because staff asked to move it because they cannot take it. Postgres allows many NULLs in a unique column.
- The lead choosing a new time is **one** UPDATE statement that sets `slot_start`, `status = 'booked'` and `updated_at`. If the new time is taken, Postgres raises error `23505`, nothing changes, and the lead sees "Sorry, that time was just taken. Please pick another time."
- A lead can only pick a time when they have no booking, or when `status` is `move_requested`. Otherwise their link shows their booking and nothing to change.

**Every table has Row Level Security on and no policies.** This is part of the model, not an extra.

## Steps

### Step 1. A deployed, empty app

- **Build:** the repository layout from TECH-STACK.md; `netlify.toml` (publish folder, functions folder, `NODE_VERSION`, the response headers); the `html` escaping helper; `public/app.css`; the shared error wrapper and the environment check; the header and footer; the landing page at `/`; `/robots.txt`.
- **Why here:** it has no outside dependency except Netlify, and it proves the deploy path before anything depends on it. Doing it later hides deployment faults behind feature faults.
- **Demonstrable:** open `PUBLIC_BASE_URL` on a phone: a styled page that fits a 360px screen with no sideways scroll. The response headers (`Referrer-Policy`, `X-Robots-Tag`, `Cache-Control: no-store`) are present. Unsetting one environment variable in Netlify makes the page show the friendly error, not a stack trace.
- **Breaks downstream if wrong:** the `html` helper is used by every later page, so a missed escape becomes a leak on every screen. A wrong function path list means pages that work locally return 404 in production.
- **Checks:** `<script>` in an interpolated value is escaped; an error inside a handler returns a short friendly page and no stack trace; every function response carries the headers.

### Step 2. The database and the data model

- **Build:** the five tables above as migrations in `supabase/migrations/`, with Row Level Security on every table; the Supabase client in `netlify/lib/db.js`; a status page at `/health` that reads "database: ok" or "database: needs attention", and checks that all five tables are reachable.
- **Why here:** every later step stores or reads something. It comes immediately after the deployed skeleton so a pushed-but-wrong schema is found while there is nothing to lose.
- **Demonstrable:** `PUBLIC_BASE_URL/health` shows "database: ok". The test run prints each table with its Row Level Security status.
- **Breaks downstream if wrong:** everything. See "the decision most expensive to reverse".
- **Checks:** (a) a test lists every table in the `public` schema and fails if any has Row Level Security off, which also catches tables added later; (b) the anon key can neither read nor write any table; (c) inserting two bookings with the same `slot_start` fails with `23505`; (d) several rows with `slot_start` NULL are accepted; (e) inserting two messages with the same `external_id` fails.

### Step 3. The FAQ matcher (no network, no database)

- **Build:** the matcher over `content/faq.json` with its fixed threshold, as described in TECH-STACK.md; the fixed handoff line "A staff member will help you soon"; a command, `npm run ask "<question>"`, that prints the answer or the handoff line.
- **Why here:** it is tier 0, it is the part of the product the client values most, and every channel (WhatsApp, simulated call, real call) is told the same answers. It can be finished and judged on its own.
- **Demonstrable:** run the command with the two example questions from the PRD and one nonsense question. The first two print answers. The third prints the handoff line.
- **Breaks downstream if wrong:** a threshold too low answers wrongly (the PRD forbids guessing). A threshold too high sends every question to staff, so the product looks broken. Neither is visible until someone asks.
- **Checks:** the 5 common questions each return the right entry; 3 off-topic questions each return the handoff line; the same question in different capitalisation and punctuation returns the same entry. **If fewer than 5 real entries exist yet, the sample entries are used and the build log says so.**

### Step 4. Simulated WhatsApp: a message in, a reply out

- **Build:** the `Channel` interface with the five reasons and the `sim` implementation; the inbound handler (normalise the phone number, find or create the lead, store the inbound message, answer, store the outbound message, set `needs_help` when the matcher gives the handoff line, set `first_reply_sent_at`); `/sim/whatsapp`, a chat page with a phone number field and a message box, returning 404 unless `CHANNEL=sim`.
- **Phone numbers:** a number typed into a page is accepted as `+` followed by digits, ignoring spaces and dashes; a 10-digit number gets `+91` in front; anything else is refused with a friendly message. Twilio's `whatsapp:+...` is stripped of its prefix. The result is stored in this one form.
- **Rules:** every message from a lead gets one reply, and the app works out what the lead wants the way a simple chatbot does. A greeting ("hi") gets a friendly hello that asks what they would like to know and suggests a few questions, with no link. A question that matches an entry gets its answer and "Is there anything else I can help you with?", with no link. A thank you gets a polite reply, with no link. A request to book ("book", "schedule", "call", "appointment" and similar) gets the link `PUBLIC_BASE_URL/b/<token>`. Anything else gets the handoff line plus the link, and sets `needs_help`. The first reply to a lead uses reason `first_reply`, later replies use `answer`. Nothing else is ever sent from this handler.
- **Why here:** it makes PRD features 1 and 2 demonstrable with no Twilio. It also puts real leads and messages into the database, which the booking and staff steps need.
- **Demonstrable:** on a phone, open `/sim/whatsapp`, type "Hi" and get a hello that asks what you need. Type "How much is the course?" and get the answer. Type "I want to book a call" and get the link. Type nonsense and get the handoff line and the link.
- **Breaks downstream if wrong:** the lead record and its token are what every later step finds a person by. A reply sent outside the handler breaks the PRD's "nothing beyond the first reply" rule, and the `Channel` guard is the only thing preventing it.
- **Checks:** `Channel.send` rejects an unlisted reason, and rejects `first_reply` and `answer` when called outside the inbound handler; a second message from the same lead does not create a second lead; the same inbound message sent twice with the same `external_id` produces one reply.

### Step 5. Free times, shown on the booking page (read-only)

- **Build:** the slot generator (working days and hours from `content/config.json`, constant +5:30 offset, excludes past times, times inside the minimum notice and times already booked); `/b/<token>`, which shows the free times grouped by day as large radio tiles, formatted in IST and labelled "IST"; a friendly "this link doesn't work" page for an unknown token. No saving yet.
- **Why here:** time handling is the easiest thing to get silently wrong, so it is built and looked at on its own before anything is written to the `bookings` table.
- **Demonstrable:** open the link from Step 4 on a phone. The times shown are in IST and are ones you would believe (10:00, not 04:30 or 15:30). Nothing is wider than the screen.
- **Breaks downstream if wrong:** a wrong offset books people at the wrong hour, and it still looks like it works.
- **Checks:** `10:00 IST` is stored as `04:30 UTC`, and the reverse; the generator returns no past times; with a booked slot in the database, that slot is absent; an unknown token returns the friendly page and not a 500.

### Step 6. Booking a time

- **Build:** the form post on `/b/<token>`: name and chosen time; the booking insert; the "Your call is booked" page showing the time and that staff will confirm it; `leads.name` is saved.
- **Why here:** this is the one write in the whole product that two people can race for. It is built before anything depends on it, and on its own.
- **Demonstrable:** book a time on a phone and see "Your call is booked." Open the same link on a second device and book the same time: "Sorry, that time was just taken. Please pick another time." and the list is shown again without that time.
- **Breaks downstream if wrong:** staff and the lead disagree about who holds a slot.
- **Checks:** two simultaneous requests for one time (`Promise.all`) give exactly one success and one "just taken"; the insert is a single statement, never a read followed by a write; an empty name is refused with a friendly message; the page for a lead who already has a booking shows the booking and no tiles.

### Step 7. Staff sign-in

- **Build:** `/staff/sign-in`; the passcode check; the signed session cookie; the lock-out after 5 failed attempts from one IP in 15 minutes; the single shared check every `/staff/*` handler must call; `/staff` as an empty page that says "Leads" and shows nothing yet.
- **Why here:** before any screen that shows lead details. It needs only `login_attempts`, so it could come earlier, but there is nothing for it to protect until Step 6 has created leads, and nothing to show until Step 8.
- **Demonstrable:** open `/staff` signed out and land on sign-in. A wrong passcode five times, then the sixth try with the right passcode, is refused with a friendly message. The right passcode first time shows "Leads".
- **Breaks downstream if wrong:** every staff screen and the demo-call page rely on it.
- **Checks:** forged, altered and expired cookies are all refused; an unknown route under `/staff` is also refused when signed out (so a forgotten check cannot hide); the cookie is `HttpOnly; Secure; SameSite=Lax`; a wrong passcode never reveals how close it was.

### Step 8. The leads list and lead details

- **Build:** `/staff` lists every lead (name, their questions, call time, a "needs help" mark); `/staff/leads/<id>` shows one lead's questions in order, the booked time, and its status. No buttons yet.
- **Why here:** it is the first screen with real private data, so it comes straight after sign-in, and before the buttons that change state so that a wrong display is not hidden by a state change.
- **Demonstrable:** after Step 6, sign in on a phone and see your name, the questions you asked and the time you picked.
- **Breaks downstream if wrong:** staff act on what this screen says.
- **Checks:** a lead who asked a question the matcher could not answer is marked; lead-written text containing `<script>` shows as text; every route requires sign-in; the pages send `no-store`.

### Step 9. Confirm and Ask to move

- **Build:** the two buttons on lead details; the state changes defined under the data model; the messages sent to the lead through `Channel.send` (`confirmed`, and `ask_to_move` with the booking link); the lead's side of a move on `/b/<token>`, which shows the earlier time and the free times.
- **Why here:** it is the last tier 1 step. It needs the booking, the staff screen and the channel, and it is where the booking model is exercised hardest.
- **Demonstrable:** Confirm: the lead's simulated chat shows the confirmation. Ask to move: the lead's chat shows a message with a link, the old time becomes free for someone else, the lead picks a new time, and staff see the new time.
- **Breaks downstream if wrong:** a time held by nobody, or by two people, and a lead who is told the wrong thing.
- **Checks:** after Ask to move, the old time is bookable by another lead; picking an already taken time during a move changes nothing; a lead whose booking is `booked` or `confirmed` cannot change it; Confirm and Ask to move each send exactly one message.

### Step 10. Real WhatsApp through the Twilio sandbox

- **Build:** the Twilio signature check (against `PUBLIC_BASE_URL` plus the path, never against the URL as the function sees it); `/webhooks/whatsapp`; the `twilio` channel implementation (Twilio's send call by `fetch`); the `MessageSid` stored as `external_id`; the empty reply to Twilio; `CHANNEL=twilio` turns off `/sim/*`. **If Twilio's send call fails, the app does not retry. It sets `leads.needs_help` to true so staff see the lead, logs the lead's id only, and still answers Twilio with success so Twilio does not send the message again.**
- **Why here:** it is the first step with a service that can fail through no fault of the code, and everything else already works through the simulator. A failure here cannot be mistaken for a logic bug.
- **Demonstrable:** from a phone that has joined the sandbox, send "How much is the course?" to the sandbox number. The answer arrives within a minute. Send "I want to book a call" and a link arrives. Open the link on mobile data, book, and have staff press Confirm: the confirmation arrives on WhatsApp.
- **Breaks downstream if wrong:** the Twilio signature is the only thing that stops anyone creating leads and messages by posting to a public URL.
- **Checks:** a request with a bad or missing signature is refused; the same `MessageSid` delivered twice gives one reply; `/sim/whatsapp` returns 404 when `CHANNEL=twilio`; a failed send (Twilio replaced by a fake that errors) marks the lead `needs_help` and still returns success to Twilio; unit tests for the signature use the worked example in Twilio's own documentation.

### Step 11. The simulated phone call

- **Build:** `/staff/demo-call`: the scripted call using the browser's speech synthesis, tap-to-ask buttons, Yes and No; a box for the caller's WhatsApp number (the lead is found or created); on Yes it sends the link through `Channel.send` with reason `booking_link_after_yes`; it writes a row to `calls` with `raw` set to `{"source":"sim"}` and a summary line saying a simulated call took place, and lead details shows that row the same way it will show a real one.
- **Why here:** it is still tier 0, and it fixes what a call is in this app (greeting, questions, offer, yes or no, a record). Step 12 must fit that shape. It is also the fallback that keeps voice demonstrable when Bolna is down, out of credit, or has no number assigned.
- **Demonstrable:** signed in, run a call: ask a question, hear the answer, say yes, and the link arrives (in the simulated chat or on real WhatsApp, depending on `CHANNEL`). The call appears on the lead's details.
- **Breaks downstream if wrong:** the `calls` table and the lead details screen have to show a call record the same way for simulated and real calls.
- **Checks:** the page refuses a signed-out request; No sends nothing; Yes sends exactly one message.

### Step 12. The Bolna voice agent

- **Needs first:** the Bolna inputs in the table above. If any is missing, mark this step **BLOCKED** and go to Step 13. The simulated call from Step 11 stays as the voice demo.
- **Build:** `POST /webhooks/voice`. It refuses a request without the correct `X-Webhook-Secret` header (compared with `crypto.timingSafeEqual`). It ignores, with a success answer, any payload whose `status` is not `completed`. It takes the caller's number from the payload, normalises it as in Step 4, and finds or creates the lead; if there is no usable number it stores nothing and logs only the execution `id`. It stores the payload in `calls` (`raw` is the whole payload, `external_id` is Bolna's execution `id`, `summary` is the payload's summary). Lead details shows the summary and the transcript as escaped plain text. It sends the booking link, reason `booking_link_after_yes`, only when the "Wants booking link" answer in the payload is Yes. **The app places no calls and holds no Bolna API key.** Field names and the place of the Yes/No answer come from the real sample payload and nowhere else.
- **Why here:** it is the only step that depends on a model, the one most likely to be unavailable, and the one that does not affect any other feature. It is last so that nothing before it depends on it.
- **Demonstrable:** from a phone that has joined the Twilio sandbox, call the number assigned to the Bolna agent. Ask a common question and hear an answer. Ask something outside the FAQ and it should say staff will help (record honestly whether it did). Say yes to the link. Within about a minute of hanging up the booking link arrives on WhatsApp, and the lead's details show the summary and transcript. (The link arrives after the call, not during it.)
- **Breaks downstream if wrong:** wrong field names fail silently as empty summaries or a missing link. A link sent without a yes breaks the PRD's rule.
- **Checks:** a request with a missing or wrong secret header is refused; a payload with another `status` is ignored; the same call delivered twice makes one `calls` row; a result with no explicit yes sends no link; a payload with no usable caller number stores nothing; the page for the simulated call still works with Bolna unreachable.

### Step 13. Rehearsal and fail-closed checks

- **Build:** nothing new. Run each "Done when" in PRD.md literally, on a real phone, on mobile data, against `PUBLIC_BASE_URL`, with `CHANNEL=twilio`. Write the result of each, pass or fail, in `BUILD-LOG.md`. Then run the fail-closed checks: unset each environment variable in turn; unset `CHANNEL`; use a wrong Twilio token; wrong staff passcode.
- **Why here:** it is the only way to find a fault that appears just in front of the person watching, and it needs everything else done.
- **Demonstrable:** a log line per PRD "Done when" and per fail-closed check.
- **Breaks downstream if wrong:** this is the end; what it misses, the audience finds.
- **Checks:** no entry in `content/faq.json` is marked `"sample": true`. If one is, the step fails, because a lead would be told "SAMPLE:" text.

## Steps that can silently half-work

The build appears to succeed in each of these, and the fault shows up later, in front of someone.

| Where | What looks fine | What is actually wrong | What catches it |
|---|---|---|---|
| Step 2 | The app works | A table has Row Level Security off, so anyone with the project's public key can read every lead | The all-tables test, run on every build |
| Step 3 | Questions get answers | The threshold lets a wrong entry through, or sends everything to staff, or the answers are sample text | The 5 plus 3 test, and the Step 13 sample check |
| Step 5 | A list of times appears | Every time is 5 hours 30 minutes off | The `10:00 IST = 04:30 UTC` test, and looking at the page |
| Step 6 | Booking works in a single-user test | The app reads then writes, so two simultaneous leads can both succeed | The simultaneous-request test |
| Step 7 | Sign-in works | One staff route forgot the check | The test that requests an unknown `/staff` route signed out |
| Step 10 | The webhook works | The signature is checked against the wrong URL, so the agent "fixes" it by turning the check off | The bad-signature test, run against the deployed address |
| Step 10 | The lead gets a reply | Twilio re-sent the webhook, and the lead got two first replies | The duplicate `MessageSid` test |
| Step 12 | The call happens | Field names were guessed, so summaries are empty or the link is sent without a yes | The sample payload and the no-explicit-yes test |
| Any step | Works under `netlify dev` | An environment variable, function path or migration is missing in production | Every step is checked on the deployed address |
| Any step | Works today | The Supabase project paused after about a week of inactivity | Open the Supabase project before each session, and before the demo |
| Setup | `CHANNEL` is unset and the app picks `sim` | The public simulated chat is open to anyone | No default for `CHANNEL`, enforced in Step 1 |
