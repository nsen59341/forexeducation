# BUILD-BRIEF.md

You are building this application from this brief. Read all of it before writing any code.

## 0. How to use this brief

1. **Nothing in this brief is a new decision.** Every rule comes from one of three source documents, and each section says which: `[PRD]` is [PRD.md](PRD.md), `[TS]` is [TECH-STACK.md](TECH-STACK.md), `[IP]` is [IMPLEMENTATION-PLAN.md](IMPLEMENTATION-PLAN.md).
2. **If this brief and a source document disagree, the source document wins.** Say so in `BUILD-LOG.md` and follow the source.
3. **You do not make decisions.** If something is not decided here or in the sources, stop at that point, write the question in `BUILD-LOG.md`, and carry on with any step that does not depend on it. Do not choose a library, a column, a route, a colour or a piece of wording that is not given.
4. **Build in the order in section 9, one step at a time.** A step is finished only when its checks pass on the deployed address. A failing check stops the build at that step. Never weaken a check to pass it.
5. **Write one line to `BUILD-LOG.md` after every step:** the step, what passed, anything skipped or blocked.
6. **Do not invent content.** FAQ answers, prices, opening hours and policies come from the organisation. If they are missing, use entries marked `"sample": true` whose answers begin with "SAMPLE:".

## 1. Business context `[PRD]`

An educator teaches people who are new to retail forex trading. Prospective students (leads) message or call on WhatsApp. When staff are busy or out, nobody answers, and the lead goes to another educator. Each lost lead is a lost student.

- **Lead:** wants a quick, friendly answer and an easy way to pick a time to talk to a person.
- **Staff member:** wants to see who the lead is, what they asked and when the call is, so they can confirm it or move it.
- **Success:** a lead gets an instant, friendly reply and books a call with staff instead of going elsewhere.
- **This is a demo build** that will be shown live. It runs on Netlify. WhatsApp goes through the Twilio sandbox. [TS]

## 2. Feature specifications `[PRD]`

Six features. Each "Done when" is a test that will be run literally (section 10).

1. **WhatsApp auto-reply.** When a lead sends a WhatsApp message, the app replies at once, in under one minute, even when no staff are online. The reply is friendly. A greeting is answered with a hello that asks what the lead needs. A common question is answered. The link to book a call is sent when the lead asks to book, or when the app cannot answer.
2. **Answers to common questions.** The app answers using the organisation's own written answers. Asked 5 common questions, each gets a correct answer. Asked something it does not know, it says "A staff member will help you soon" and tells staff. It never guesses.
3. **Voice agent.** When staff cannot pick up, a voice agent answers, gives the same answers as the WhatsApp reply, and offers to send a booking link on WhatsApp. The link is sent only if the caller says yes.
4. **Simple booking page.** The lead opens a web page, enters their name, picks a free time and books a call. They see "Your call is booked." The same time cannot be booked by two leads.
5. **Staff view of leads.** A staff member signs in and sees each lead's name, their questions and the booked time.
6. **Confirm or ask to move.** Staff can press "Confirm", and the lead is told the time is confirmed. Staff can press "Ask to move", and the lead gets a WhatsApp message with a link to the booking page. When the lead picks a new time, staff see it. The lead always picks the time.

**Screens:** WhatsApp chat (not an app screen), booking page, booking-done page, staff sign-in, leads list, lead details.

**Not in version 1:** sending anything beyond the first reply without the lead's okay (follow-ups, offers, reminders); payments; a phone app.

**Rules that apply everywhere:**
- **Privacy.** A lead's name, phone number and questions are private. Staff must sign in before they see anything. Leads see only their own booking. Never share lead details with anyone else.
- **Errors.** Show a short, friendly message that says what happened and what to do next, for example "Sorry, that time was just taken. Please pick another time." Never show technical error codes, stack traces or raw exception text.
- **Phone.** Every screen works on a small phone screen (section 8).

## 3. Data model `[IP]`

Create exactly these tables, in `supabase/migrations/`. Add indexes if you need them. Add no other columns or tables. Do not change this model after Step 2.

| Table | Columns | Rules |
|---|---|---|
| `leads` | `id` uuid pk; `phone` text not null **unique** (E.164, for example `+919876543210`); `name` text null; `token` uuid not null **unique** default `gen_random_uuid()`; `needs_help` boolean not null default false; `first_reply_sent_at` timestamptz null; `created_at` | A lead is identified by phone number only. `token` is the only thing that appears in lead-facing URLs. |
| `messages` | `id` uuid pk; `lead_id` fk `leads` not null; `direction` check (`in`, `out`); `channel` check (`whatsapp`, `sim`, `voice`); `reason` text null, one of the five reasons below, null when `direction` is `in`; `body` text not null; `external_id` text null **unique**; `created_at` | `external_id` is Twilio's `MessageSid`. It stops a re-sent webhook from producing a second reply. |
| `bookings` | `id` uuid pk; `lead_id` fk `leads` not null **unique**; `slot_start` timestamptz **unique**, nullable; `previous_slot_start` timestamptz null; `status` check (`booked`, `confirmed`, `move_requested`); `created_at`; `updated_at` | One booking per lead. One calendar for the whole organisation: two leads never hold the same time. |
| `calls` | `id` uuid pk; `lead_id` fk `leads` not null; `summary` text null; `raw` jsonb not null; `external_id` text null **unique**; `created_at` | `raw` is the payload as received. |
| `login_attempts` | `id` uuid pk; `ip` text not null; `created_at` | Used only for the sign-in lock-out. |

**Row Level Security is on for every table, with no policies.** The anon key must read and write nothing.

**Moving a booking:**
- "Ask to move" sets `previous_slot_start` to the current `slot_start`, sets `slot_start` to NULL and `status` to `move_requested`. This frees the time.
- The lead's new pick is one UPDATE that sets `slot_start`, `status = 'booked'` and `updated_at`. A taken time raises `23505`, nothing changes, and the lead sees "Sorry, that time was just taken. Please pick another time."
- A lead can pick a time only when they have no booking, or `status` is `move_requested`.
- Booking a time is a single INSERT. Never read to check availability and then write.

**Message reasons** (the only five): `first_reply`, `answer`, `booking_link_after_yes`, `confirmed`, `ask_to_move`. `first_reply` and `answer` may be sent only while handling a message the lead has just sent.

**Time:** store `timestamptz`. The only zone is `Asia/Kolkata`, IST, a constant +5:30 with no clock changes. `10:00 IST` is `04:30 UTC`. Every time shown to anyone is formatted with `Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata' })` and labelled "IST", whatever the viewer's device zone is.

**Phone numbers:** accept `+` and digits, ignoring spaces and dashes. A 10-digit number gets `+91`. Anything else is refused with a friendly message. Strip Twilio's `whatsapp:` prefix. Store only this form. `[IP Step 4]`

## 4. Model-provider chain `[TS]`

**There is no model-provider chain.** The application makes no AI calls, by design, so that everything works when every AI provider is down.

The single exception is the voice agent:

1. **Bolna** ([bolna.ai](https://www.bolna.ai/)) answers calls to a phone number assigned to its agent. The agent is set up in Bolna's dashboard. The app never calls Bolna. It only receives the finished-call result at `/webhooks/voice`.
2. If Bolna fails, is out of credit or has no number, `/staff/demo-call` is the simulated call (browser speech synthesis, the same FAQ matcher). There is no other fallback.

WhatsApp has no fallback chain. `CHANNEL=twilio` is real WhatsApp. `CHANNEL=sim` is the simulated chat, used for tests and when the sandbox opt-in has lapsed. There is no automatic switch between them.

If Twilio's send call fails: do not retry, set `leads.needs_help` to true, log only the lead's id, and still return success to Twilio so it does not re-send. `[IP Step 10]`

## 5. Stack, dependencies and transport rules `[TS]`

**Platform:** Netlify (static files in `public/`, functions in `netlify/functions/`). Database: Supabase (hosted Postgres). WhatsApp: Twilio sandbox. Voice: Bolna.

**Language:** plain JavaScript, ES modules, no build step, no TypeScript. Use nothing newer than Node 22 features. Pin `NODE_VERSION` in `netlify.toml`.

**Dependencies, complete list:**
- Runtime: `@supabase/supabase-js` (server only; use `.from(...)` only).
- Development: `netlify-cli`, `supabase` (the CLI).
- Nothing else. Anything not on this list needs the owner's approval, which means stop and ask.

**Server code:**
- One function file per route family in `netlify/functions/`. Each is `export default async (req, context) => new Response(...)` with `export const config = { path: [...] }` listing exact paths. No catch-all `/*`. Shared code goes in `netlify/lib/`.
- Pages are server-rendered HTML built only with one `html` tagged-template helper (about 15 lines) that escapes every interpolated value. The booking form works as a plain form post. Browser JavaScript is vanilla, in one small file, for the voice demo page only.
- `content/config.json` (hours, days, slot length, days ahead, minimum notice, staff names) and `content/faq.json` (each entry: `question`, `keywords[]`, `answer`) are `import`ed, never read with `fs` at runtime.
- The FAQ matcher is hand-written, about 50 lines: lowercase, strip stopwords, count keyword hits, and answer only above a fixed threshold. Below it, reply "A staff member will help you soon" and set `needs_help`.
- Nothing is kept in memory between requests.
- The Supabase client is created once in `netlify/lib/db.js` with `SUPABASE_URL` and the secret key and `auth: { persistSession: false }`.

**Routes: the only ones that may exist.** Any other path is a friendly 404.

| Path | Methods | Who | What it does |
|---|---|---|---|
| `/` | GET | Anyone | The landing page: header with navigation, introduction, a chat button, three "how it works" steps, footer. No lead data, no technical status. |
| `/health` | GET | Anyone | "Running" and "database: ok" or "database: needs attention". No lead data. |
| `/robots.txt` | GET | Anyone | Disallow everything. |
| `/b/:token` | GET, POST | The lead (token) | Free times and booking, or the existing booking. |
| `/b/:token/done` | GET | The lead (token) | "Your call is booked." |
| `/webhooks/whatsapp` | POST | Twilio | Receive a WhatsApp message. Signature checked. |
| `/webhooks/voice` | POST | Bolna | Receive a finished call. Header `X-Webhook-Secret` compared with `crypto.timingSafeEqual`. |
| `/sim/whatsapp` | GET, POST | Anyone, only when `CHANNEL=sim`, otherwise 404 | Simulated chat. |
| `/staff/sign-in` | GET, POST | Anyone | Sign-in form. The only `/staff` route without a session. |
| `/staff` | GET | Staff | Leads list. |
| `/staff/leads/:id` | GET | Staff | Lead details. |
| `/staff/leads/:id/confirm` | POST | Staff | Confirm. |
| `/staff/leads/:id/move` | POST | Staff | Ask to move. |
| `/staff/demo-call` | GET, POST | Staff | The simulated call. |

**Transport rules:**
- **Headers on every function response:** `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`.
- **Staff sign-in:** one shared passcode (`STAFF_PASSCODE`, at least 16 random characters), compared with `crypto.timingSafeEqual`. The session is a stateless cookie holding an expiry and an HMAC-SHA256 signature made with `SESSION_SECRET`, `HttpOnly; Secure; SameSite=Lax`, lasting 8 hours. Five failed attempts from one IP (`context.ip`) in 15 minutes lock that IP out, tracked in `login_attempts`. Every `/staff/*` handler calls one shared check.
- **Lead access:** `/b/<token>` with `token = crypto.randomUUID()`. No sequential IDs in any lead-facing URL.
- **Twilio inbound:** `POST /webhooks/whatsapp`, form-encoded. Verify `X-Twilio-Signature` with `node:crypto` (HMAC-SHA1 of the full public URL plus the sorted form fields, keyed with the auth token). **Use `PUBLIC_BASE_URL` plus the path as the URL, never the URL as the function sees it.** Store `MessageSid` as `messages.external_id`. Answer at once with an empty TwiML `<Response/>`, then send the real reply through `Channel.send`.
- **Twilio outbound:** `fetch` POST to `/2010-04-01/Accounts/{SID}/Messages.json` with Basic auth, `From=whatsapp:<sandbox number>`, `To=whatsapp:<lead>`.
- **Bolna (set up in its dashboard, not by the app):** one agent whose instructions are the greeting and the full text of `faq.json`, with a phone number assigned so it answers incoming calls; call summary on; one Yes/No extraction named "Wants booking link" (Yes only if the caller clearly said yes to receiving the link on WhatsApp); webhook `<PUBLIC_BASE_URL>/webhooks/voice`, triggered on `completed` only, with custom header `X-Webhook-Secret` set to `VOICE_WEBHOOK_SECRET`. **The app places no calls and holds no Bolna API key.** For each `completed` payload the app finds or creates the lead from the caller's number (`user_number`), stores the payload in `calls` (`external_id` is Bolna's execution `id`), shows the summary and transcript on lead details as escaped plain text, and sends the booking link only if "Wants booking link" is Yes. Any other `status` is ignored with a success answer. With no usable caller number, store nothing and log only the execution `id`. **Where the Yes/No answer sits in the payload comes from a real sample payload only (Bolna's `extracted_data` shape has been changing). Never guess a field name.** The link is sent after the call ends, not during it. The three Bolna sender IPs are not enforced.
- **`Channel` interface:** `send(to, text, reason)` accepts only the five reasons and throws on any other. Implementations: `twilio` and `sim`. Chosen by `CHANNEL`.
- **Fail closed:** a missing or empty environment variable makes every function return the friendly error page and log the variable's name, never its value. `CHANNEL` has no default.
- **Voice agent instructions** (set in Bolna's dashboard) contain only the greeting and the text of `faq.json`, with: answer only from this text; otherwise say "A staff member will help you soon". They contain no lead details.

**Environment variables** (Netlify, marked secret): `PUBLIC_BASE_URL`, `STAFF_PASSCODE`, `SESSION_SECRET`, `CHANNEL`, `VOICE_WEBHOOK_SECRET`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`. There is no Bolna key. Commit `.env.example` with no values. Never commit `.env`.

## 6. Hard exclusions `[TS]`

Do not use any of these. If you think you need one, stop and ask.

**Libraries and services**
- **Servers and frameworks:** Express, Fastify, Hono, Koa, serverless-http, any web framework. Netlify Edge Functions, Forms, Identity, Blobs; Netlify Scheduled or Background Functions.
- **Storage:** SQLite, `better-sqlite3`, `node:sqlite`, any file written at runtime. Netlify Database, Neon, Firebase, Airtable, MongoDB, Redis. Prisma, Drizzle, Sequelize, TypeORM, any ORM.
- **Supabase features:** Supabase Auth, Realtime, Storage, Edge Functions, and `supabase-js` in any browser code.
- **Messaging:** the `twilio` npm package or any vendor SDK. Meta WhatsApp Cloud API. ngrok, `cloudflared` and any tunnel. `whatsapp-web.js`, Baileys and any unofficial WhatsApp library.
- **AI and voice:** any LLM or AI SDK, Netlify AI Gateway, embeddings, vector databases, any "AI fallback" for unanswered questions. Bolna is the one exception, for voice only. Twilio Voice and any telephony or voice platform other than Bolna. `SpeechRecognition` / `webkitSpeechRecognition`.
- **Front end:** React, Vue, Svelte, Next.js, Vite, Webpack, any bundler or transpiler, TypeScript. Tailwind, Bootstrap, CSS-in-JS, any UI kit other than the design kit already in `public/assets`. Anything loaded from a CDN or a third party at page load (fonts including Google Fonts, scripts, icons, analytics, maps). FullCalendar, flatpickr, react-datepicker, react-big-calendar, any date or calendar widget.
- **Dates:** moment, dayjs, date-fns, luxon, `Temporal`.
- **Auth:** Passport, Auth.js/NextAuth, Clerk, Auth0, Firebase Auth, bcrypt, JWT libraries, any user table.
- **Jobs and notifications:** node-cron, BullMQ, agenda, any scheduler or queue; nodemailer, SendGrid, web-push, any email, SMS or push service. socket.io, `ws`, any real-time layer.
- **Utilities replaced by built-ins:** axios, node-fetch, got, dotenv, nodemon, cors, body-parser, cookie-parser.
- **Testing:** Jest, Vitest, Mocha, Playwright, Puppeteer, Cypress. Use `node:test`.
- **Telemetry:** Sentry, LogRocket, Google Analytics, any third-party logging or telemetry.
- **Hosting:** Dockerfile, docker-compose, Vercel, Render, Fly, or any host or CI/CD config other than Netlify.

**Patterns**
- Keeping anything in memory between requests (sessions, counters, caches of lead data).
- A catch-all function path (`/*`).
- Reading `content/*.json` with `fs` at runtime.
- Putting user-supplied text into HTML any way other than the `html` helper.
- Sending a message whose reason is not on the five-item list, or sending `first_reply` or `answer` when the lead has not just written.
- Checking slot availability in the browser, or by a read followed by a write.
- Giving an answer when the FAQ score is below the threshold, "just in case".
- Sequential or guessable IDs in a lead-facing URL.
- Any `/staff/*` route that skips the shared sign-in check; any `/sim/*` route that answers when `CHANNEL` is not `sim`.
- Trusting a Twilio webhook without checking its signature, or a voice webhook without its secret.
- Guessing Bolna's payload fields.
- Placing any call from the app, or calling Bolna's API at all.
- Sending the booking link after a call without an explicit yes.
- Letting WhatsApp, booking, FAQ answers or the staff screens depend on Bolna being reachable.
- Putting lead details into the voice agent's instructions.
- Creating a table without Row Level Security, adding a policy "to make it work", or using the anon key anywhere.
- Putting a token, the passcode, `SESSION_SECRET` or `SUPABASE_SECRET_KEY` in client code, a response or the repository.
- Logging a lead's name, number or questions. Log ids only.
- Returning stack traces, error codes or raw exception text.
- Storing lead data in `localStorage` or in any cookie except the signed session cookie.
- Any runtime network request other than Supabase and Twilio's send call.

## 7. Design `[TS]`

The landing page (`public/index.html`) is built from the design-taste-frontend kit in `public/assets` and must end in `GATE: PASS` from the skill's gate. Do not edit the kit's files. The app pages use `public/app.css`, which carries the same design as CSS variables:

| Token | Value |
|---|---|
| Palette | text `#141414`, muted `#4a5068`, ground `#c3d7e5`, surface `#d0e0eb`, cards `#ffffff`, accent `#0f5257`, error `#9c2a22`, notice `#fff4ce`, tints `#e1efed` and `#fbe9e7` |
| Font | Schibsted Grotesk, served from `public/assets/fonts` (never from Google) |
| Sizes | body 16px/1.5, page title 28px, section title 22px, nothing under 14px |
| Spacing steps | 4, 8, 12, 16, 24, 32px |
| Radius | 12px on cards, buttons and tiles; 8px on inputs |
| Content column | 640px for lead pages, 960px for staff pages, centred |
| Header and footer | On every page: the dots mark and the name; the landing page adds navigation, staff pages a "Leads" link |
| Theme | One light theme only |

## 8. Mobile rules `[PRD, TS]`

- Every screen works on a 360px-wide screen. Nothing needs sideways scrolling. `box-sizing: border-box` everywhere. Nothing is wider than the viewport.
- Buttons and every tappable control are at least 48px tall, with at least 8px between them.
- Text is easy to read without zooming: body 16px, nothing under 14px. Inputs are at least 16px so iOS does not zoom into them.
- The slot picker is native radio inputs styled as large tiles, grouped by day, inside a form. It works without JavaScript.
- The booking page is opened on a phone from a WhatsApp link: it must load fast on a poor connection. No CDN, no web fonts, no framework.
- Check every page in Chrome device emulation at 360px wide. There is no automated test for layout. At least once, check on a real phone on mobile data.

## 9. Build order `[IP]`

Rule: build in tiers. Tier 0 needs nothing outside the code. Tier 1 needs only our database. Tier 2 needs Twilio. Tier 3 needs a model. Each step ends with: run the tests, `supabase db push` if there are new migrations, deploy, repeat the step's check on `PUBLIC_BASE_URL`, write a `BUILD-LOG.md` line.

| Step | Build | Seen when finished | Checks |
|---|---|---|---|
| 1 | Empty deployed app: `netlify.toml`, `html` helper, `app.css` with tokens, header and footer, error wrapper and environment check, the landing page `/`, `/robots.txt` | The public URL shows a styled page on a phone, with the headers; an unset variable shows the friendly page | `<script>` escaped; handler errors show a friendly page without a stack trace; all responses carry the headers |
| 2 | The five tables with Row Level Security; `db.js`; "database: ok" on `/health` | `/health` says "database: ok" | Every `public` table has RLS on; anon key reads and writes nothing; duplicate `slot_start` gives `23505`; many NULL `slot_start` accepted; duplicate `external_id` refused |
| 3 | FAQ matcher, threshold, handoff line, `npm run ask "<question>"` | The command prints answers and the handoff line | 5 common questions right; 3 off-topic questions give the handoff line; case and punctuation do not matter |
| 4 | `Channel` with five reasons and `sim`; inbound handler; phone normalising; `/sim/whatsapp` | On a phone: "Hi" gets a hello asking what you need; a question gets its answer; "I want to book a call" gets the link; nonsense gets the handoff line and the link | `send` rejects unlisted reasons and out-of-handler `first_reply`/`answer`; same lead is not duplicated; same `external_id` gives one reply |
| 5 | Slot generator; read-only `/b/<token>`; unknown-token page | Times in IST on a phone, no sideways scroll | `10:00 IST` = `04:30 UTC`; no past times; booked slots absent; unknown token gives the friendly page |
| 6 | Booking post; "Your call is booked"; name saved | Book on a phone; booking the same time on a second device is refused politely | Simultaneous requests give one success; single-statement insert; empty name refused; existing booking shows no tiles |
| 7 | `/staff/sign-in`, signed cookie, lock-out, shared check, empty `/staff` | Signed out lands on sign-in; sixth try after five wrong is locked; right passcode shows "Leads" | Forged, altered, expired cookies refused; unknown `/staff` route refused when signed out; cookie flags |
| 8 | Leads list and lead details | Your name, questions and time appear for a signed-in staff member | Needs-help lead marked; `<script>` shown as text; sign-in required; `no-store` |
| 9 | Confirm and Ask to move; lead's move flow | Both buttons message the lead; the old time frees up; new pick appears for staff | Old time bookable by another lead; taken time during a move changes nothing; `booked`/`confirmed` cannot be changed by the lead; one message per button |
| 10 | Twilio: signature, webhook, `twilio` channel, `MessageSid` idempotency, send-failure rule | From a joined phone: reply with answer and link within a minute; book on mobile data; Confirm arrives on WhatsApp | Bad signature refused; duplicate `MessageSid` gives one reply; `/sim/*` is 404 when `CHANNEL=twilio`; failed send marks `needs_help` and returns success; signature unit test uses Twilio's documented example |
| 11 | `/staff/demo-call`, the simulated call, and the `calls` record on lead details | Signed in, run a call, say yes, the link arrives | Signed-out request refused; No sends nothing; Yes sends exactly one message |
| 12 | `POST /webhooks/voice`: secret header, `completed` only, lead from caller number, `calls` row, summary and transcript on lead details, link only on explicit yes. **BLOCKED without its inputs.** | Call the agent's number from a joined phone, ask a question, say yes; after hanging up the link arrives and the call shows on lead details | Missing or wrong secret refused; other statuses ignored; duplicate call gives one `calls` row; no explicit yes sends no link; no usable caller number stores nothing; simulated call still works with Bolna unreachable |
| 13 | Nothing new: rehearse every "Done when" on a real phone on mobile data with `CHANNEL=twilio`; fail-closed checks | A log line per check | No FAQ entry is `"sample": true` |

## 10. Verification checklist

The build is finished only when every line is ticked, with the result in `BUILD-LOG.md`.

**The PRD's "Done when", run on a real phone against `PUBLIC_BASE_URL`:**
- [ ] Send a WhatsApp message to the sandbox number with no staff online. A friendly reply with a booking link arrives in under one minute.
- [ ] Ask 5 common questions. Each answer is correct. Ask something unknown. The reply is "A staff member will help you soon", and staff see the lead marked.
- [ ] Voice: call the Bolna agent's number from a phone that joined the sandbox. Ask a common question and hear the right answer. Say yes to the link and it arrives on WhatsApp after the call. (State whether this was the real agent or the simulated call, and whether the agent stayed inside the FAQ.)
- [ ] Open the booking link on a phone, pick a time, see "Your call is booked." A second lead cannot book that time.
- [ ] After booking, a signed-in staff member sees your name, your questions and your time.
- [ ] Press Confirm: the lead is told. Press Ask to move: the lead gets a WhatsApp message with the link, picks a new time, and staff see it.

**Rules:**
- [ ] Every page works at 360px wide with no sideways scrolling, 48px tap targets and no text under 14px.
- [ ] A signed-out request to any `/staff` path, including one that does not exist, is refused.
- [ ] The anon key can read and write nothing in any table.
- [ ] No page shows a stack trace or an error code. Every error says what happened and what to do.
- [ ] No message goes to a lead except the five allowed reasons, and none unprompted.
- [ ] `/sim/*` is a 404 when `CHANNEL=twilio`.
- [ ] Unsetting each environment variable in turn, and leaving `CHANNEL` unset, gives the friendly error page and never starts in a default mode.
- [ ] No entry in `content/faq.json` is a sample.
- [ ] The Supabase project is not paused.

## 11. Lessons list

These are failures this build is likely to hit, taken from the sections above. Each has a rule. They are anticipated failures. No record of failures from earlier builds was supplied for this brief, so add real ones here as they happen.

1. **A table without Row Level Security** works perfectly and leaks every lead. Test every table in the schema, every build.
2. **Times 5 hours 30 minutes off** look fine and book people at the wrong hour. `10:00 IST` is `04:30 UTC`. Look at the page.
3. **Read-then-write booking** passes a single-user test and double-books under two requests. Insert once and let the unique constraint decide.
4. **A staff route without the sign-in check** is invisible until someone visits it. Refuse unknown `/staff` paths too.
5. **The Twilio signature checked against the wrong URL** fails in production, and the "fix" is to turn the check off. Use `PUBLIC_BASE_URL` plus the path. Never remove the check.
6. **Twilio re-sends a webhook it thinks failed.** Without `MessageSid` as a unique key, the lead gets two first replies.
7. **A guessed Bolna field name** fails silently as an empty summary or a missing link. Bolna's `extracted_data` shape has been changing. Use the real sample payload only.
8. **A booking link sent without an explicit yes** breaks the PRD. No explicit yes, no link.
9. **A threshold too low gives wrong answers. A threshold too high sends everything to staff.** Test 5 real and 3 off-topic questions. Never ship sample answers.
10. **Works under `netlify dev`, fails on Netlify:** a missing variable, an unlisted function path, a JSON file read with `fs`, an unpushed migration. Check every step on the deployed address.
11. **An unset `CHANNEL` that defaults to `sim`** opens a public chat to anyone. There is no default.
12. **Memory kept between requests** (sessions, counters) disappears when Netlify replaces the function. State goes in Postgres or the signed cookie.
13. **A free Supabase project pauses after about a week** of low activity. Check before every session and before the demo.
14. **A model that does not obey.** Bolna's agent may answer outside the FAQ. Record honestly whether it did. Do not claim the PRD's "does not guess" is met unless the test showed it.
15. **A weakened test.** If a check fails, the step is not finished. Report it. Do not edit the check.
16. **A decision made quietly.** If the sources are silent, stop and ask. A silent choice becomes a defect nobody knows about.

## 12. Inputs, blocked steps and questions for the owner

**Inputs needed, and when** `[IP]`

| Input | Needed by |
|---|---|
| Netlify site linked to the repository, with variables set | Step 1 |
| Supabase project (not paused), its URL and secret key in Netlify, CLI logged in and linked | Step 2 |
| `content/faq.json`: the organisation's real answers, at least 5 | Step 13 (samples allowed until then) |
| `content/config.json`: hours, days, slot length, days ahead, minimum notice | Step 5 (samples allowed: 10:00 to 18:00 IST, Monday to Saturday, 30 minutes, 7 days, 60 minutes' notice) |
| Twilio SID, token, sandbox number, and demo phones that have joined | Step 10 |
| Bolna: an agent with the FAQ text, a phone number assigned, call summary on, the "Wants booking link" extraction, the webhook set with its secret header, credits, and one real sample `completed` payload | Step 12 |

If an input is missing when its step arrives, mark the step **BLOCKED** in `BUILD-LOG.md`, build every later step that does not depend on it, and say so at the end.

**Decisions the owner must confirm before the build starts:**
1. **One calendar for the whole organisation.** If more than one person takes calls at the same time, the `bookings` table is wrong and changing it later costs a migration `[IP]`.
2. **Which phone number will the Bolna agent use?** Bolna can sell you one or use your own Twilio, Plivo, Vobiz or Exotel number. Forwarding the staff's unanswered line to that number is a setting on the organisation's own phone line and is not part of this build. In the demo the caller dials the agent's number directly. Whether incoming calls work on a Bolna trial account is unverified `[TS]`.
3. **The shared staff passcode** is the only guard on every lead's details, on the public internet. Acceptable for a demo, not for real use `[TS]`.
4. **The colours in section 7 are neutral placeholders.** Change them in TECH-STACK.md before the build if the organisation has brand colours.
