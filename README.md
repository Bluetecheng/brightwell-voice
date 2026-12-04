# brightwell-voice

English/Spanish AI phone receptionist for the Brightwell insurance agency. Vapi runs the call; this Cloudflare Worker holds the business logic and shares the website's D1 database.

Design: `docs/superpowers/specs/2026-12-04-phone-assistant-design.md` · Plan: `docs/superpowers/plans/2026-12-04-phone-assistant.md`

## What it does
| Endpoint | Purpose |
|---|---|
| `POST /vapi/tools` | Vapi function tools: `create_lead`, `check_availability`, `book_appointment`, `take_message`, `office_status` |
| `POST /vapi/events` | `end-of-call-report` → `calls` table + summary email (deduped by call id) |
| `GET /health` | Liveness |

Both POST routes require `Authorization: Bearer $VAPI_SECRET` (or legacy `X-Vapi-Secret`).

## Develop
```sh
npm install --legacy-peer-deps
npm test          # 52 tests, run inside the Workers runtime with a real local D1
npm run typecheck
```

## Go live, in order
1. **D1.** Put the website's D1 `database_id` in `wrangler.jsonc`, then `npm run db:migrate:remote`.
   *Sharing the leads table:* if the site already created `leads`, the migration skips it. Make sure the site's table has `source, language, preferred_callback, call_id, assigned_agent_id, status` (add any that are missing with `ALTER TABLE leads ADD COLUMN …`).
2. **Agents.** Copy `seed/agents.example.sql` to `seed/agents.sql`, edit it, then run it with `wrangler d1 execute`.
3. **Microsoft 365.** Register an Entra app with **application** permissions `Calendars.ReadWrite` and `Mail.Send` (admin consent). Then lock it to the agents and the shared mailbox only:
   ```powershell
   New-DistributionGroup -Name "Voice Assistant Mailboxes" -Type Security -Members office@…, maria@…, tom@…
   New-ApplicationAccessPolicy -AppId <client-id> -PolicyScopeGroupId "Voice Assistant Mailboxes" -AccessRight RestrictAccess -Description "brightwell-voice"
   ```
   The shared mailbox (`SHARED_MAILBOX`) sends every email and runs `getSchedule`, so it must be in that group.
4. **Config.** Edit `vars` in `wrangler.jsonc`: agency name, hours, shared mailbox, transfer number, leads URL, carrier claims numbers.
5. **Secrets.** `wrangler secret put` each of `VAPI_SECRET`, `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET`. Then `npm run deploy`.
6. **Vapi.** In Integrations → Server Configuration, create a Bearer-token credential with the same `VAPI_SECRET`. Pick a voice that sounds natural in both languages. Then:
   ```sh
   VAPI_API_KEY=… WORKER_URL=https://brightwell-voice.<you>.workers.dev VAPI_CREDENTIAL_ID=… VOICE_ID=… npm run vapi:push            # dry run
   … npm run vapi:push -- --apply
   ```
7. **Test.** Run `docs/test-calls.md` as web calls in both languages. Then attach a phone number to the assistant (a new Vapi number, or forward the agency line).

## Decisions worth knowing
- Recording is **off**. Transcripts and summaries are kept, and the greeting says the caller is talking to an AI assistant and the call is transcribed. Have counsel confirm the wording (California is an all-party-consent state).
- The assistant never quotes, binds or advises on coverage, and never collects SSN/DOB/license/bank/card numbers. Free text is redacted anyway: SSN-shaped values, 9-digit runs and 12+ digit runs. 10–11 digit runs are kept as likely phone numbers.
- Slots: 30 min, at least 1 hour out, the next 5 business days, up to 3 offered at least 2 hours apart. A Graph mailbox the app can't read counts as busy, never free. A unique index on `(agent_id, start_at)` blocks double bookings.
- The appointment goes on the agent's calendar without inviting the caller. The caller gets the agency's own confirmation email in their language instead of an English Outlook invite.
- Calls that end in a message send one email (the message), not two.
- Nothing is saved until the caller confirms the read-back: `create_lead` and `take_message` refuse without `phone_confirmed: true` (and `email_confirmed: true` when an email is given), and answer with the exact digits or spelling to read back. Spoken emails ("ana arroba gmail punto com") are normalized first.
