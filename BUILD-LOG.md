# BUILD-LOG.md

Steps 1 to 9 were built and checked in one run. Netlify and the real Supabase project could not be used, so every "check on the deployed address" was done against `netlify dev` (real Netlify routing and bundling) with a local Supabase.

| Step | Result |
|---|---|
| 1. Deployed empty app | Built. Headers, friendly 404, error wrapper, environment check pass in tests and over `netlify dev`. **Not deployed: no Netlify site or login was available.** |
| 2. Database and data model | Migration written and applied to the local Supabase. RLS, anon-key and uniqueness tests pass. **Not applied to the real project: no Supabase login, database password or access token was available, and the project in `.env` is not reachable through the available tools. The real project's home page honestly says "database: needs attention".** |
| 3. FAQ matcher | Built. 5 questions answered, 5 off-topic questions handed to staff. Entries are all `"sample": true`. |
| 4. Simulated WhatsApp | Built and passing, including duplicate message and simultaneous first reply. |
| 5. Free times on the booking page | Built and passing (`10:00 IST` = `04:30 UTC`). |
| 6. Booking a time | Built and passing, including two simultaneous requests for one time. |
| 7. Staff sign-in | Built and passing (lock-out, forged and expired cookies). |
| 8. Leads list and details | Built and passing. |
| 9. Confirm and Ask to move | Built and passing. |

`npm test`: 62 of 62 pass against the local Supabase (`npx supabase start`, Docker).
End to end over `netlify dev`: chat, booking, second lead refused, sign-in, confirm, ask to move all behave.
Phone width: sign-in, chat, booking and 404 pages measured in Chrome at a 360px column: no sideways overflow, tap targets at least 48px, no text under 14px.

## Not verified
- Anything on a real Netlify deploy or the real Supabase project.
- The staff pages at 360px (they need a session; they use the same classes).
- A real phone on mobile data.
- Netlify Functions on Node 22 (local run used Node 26).
