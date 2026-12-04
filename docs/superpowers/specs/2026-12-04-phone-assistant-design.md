# Bilingual Phone Assistant for Brightwell: Design

Status: draft for approval · 2026-12-04 · Phase 1 covers phone only. Inbox replies come later.

## 1. Intent

The agency's main line is answered by an AI assistant that speaks English and Spanish. Its job is to make sure no caller goes unheard. New business becomes a lead in the same Brightwell D1 database the website writes to. Callers who want to talk to an agent get a booked appointment on that agent's real calendar. Existing policyholders leave a message that reaches the right person quickly. Web leads and phone leads end up in one pipeline.

## 2. Goals, non-goals, anti-goals

**Goals (phase 1)**
- Answer every call in the caller's language (English or Spanish). Switch if the caller switches.
- New business: collect name, callback phone, email (optional), ZIP, line of insurance, short description and best time to call. Save it as a lead with `source = 'phone'`.
- Scheduling: offer real open slots from an agent's Microsoft 365 calendar and book one. Send the caller a confirmation email in their language.
- Existing policyholders (claim, billing, policy change, cancellation): take a message and route it to the agency. For a new or ongoing claim, give the carrier's 24/7 claims number.
- Live transfer to a person during business hours when the caller asks for one or the request is outside scope.
- After every call: store the call record, summary and transcript. Email a short summary to the assigned agent or the shared inbox with a link to the lead.

**Non-goals (phase 1)**
- Reading or answering the agency inbox (phase 2).
- Outbound calls, SMS and reminders.
- Policy lookups, billing lookups, carrier integrations.

**Anti-goals: if any of these happen, the system has failed even when it works technically**
- It quotes a price, says something is or isn't covered, binds, changes or cancels coverage, or gives coverage advice. These all go to a licensed agent.
- It collects SSNs, driver's license numbers, dates of birth, bank or card numbers, or medical details by phone.
- It confirms or discusses any existing policy details. Caller ID alone does not prove who the caller is.
- A Spanish-speaking caller gets an English-only experience at any step: greeting, confirmations, transfer messages or emails.
- A booked appointment doesn't appear on the agent's calendar, or two callers get the same slot.

## 3. Constraints

- Cloudflare stack. Brightwell is Next.js on Cloudflare Workers (OpenNext) with D1.
- Voice layer is a managed platform (option 1, chosen). All business logic lives in our Worker so the voice layer can be replaced later.
- Calendar and email are Microsoft 365, through Microsoft Graph. *(Assumed. Not yet confirmed.)*
- Tool calls happen while the caller waits, so every tool endpoint must answer in under about 2 seconds. Slow work (emails, summaries) runs after the call.
- No call recording (decided). Vapi recording is turned off. Transcripts and summaries are still stored. California's all-party consent law has been used against AI call transcription too, so the greeting still says, in both languages, that the caller is talking to an AI assistant and the call is transcribed. *(Builder's call, not legal advice: have the agency's counsel confirm the wording.)*
- The company name, phone numbers, agents and hours are placeholders until the real agency details exist. All of these live in config, not code.

## 4. Approaches considered

| | Approach | Trade-off | Decision |
|---|---|---|---|
| 1 | **Managed voice platform (Vapi) + Cloudflare Worker for tools** | Fast to a working call and well-solved call quality. Costs a per-minute platform fee, and audio goes through a third party. | **Chosen** |
| 2 | Twilio Media Streams + realtime speech model in a Durable Object | Cheapest at volume and keeps data in our stack. Weeks of tuning latency, interruptions and transfers. | Later fallback if minute costs grow |
| 3 | Off-the-shelf AI receptionist subscription | Can't write cleanly into D1, Spanish quality varies, nothing to grow on. | Rejected |

**Platform choice: Vapi** *(decided by Leandro after a cost comparison: Vapi and Retell come out about the same per minute)*. It is API-first, so the assistant config can live in the repo as JSON and be pushed by a script. Its function tools POST to our server. Deepgram's `multi` language mode handles English/Spanish detection. It includes a `transferCall` tool. Retell is the alternate if Vapi's Spanish quality disappoints in testing. Its warm transfer with a private whisper to the agent is a plus. Nothing outside the `voice/` adapter should depend on the choice.

## 5. Design

### 5.1 Pieces

```
Caller ──► Phone number (Vapi, or forwarded from agency line)
             │
             ▼
        Vapi assistant  (prompt + voice + transcriber + tool list, config in repo)
             │  tool-calls webhook (HTTPS, shared-secret header)
             ▼
   Worker: brightwell-voice  ──► D1 (same database as the website)
             │                ──► Microsoft Graph (calendars, sendMail)
             ▼
   end-of-call-report webhook ──► store call, summary, transcript ──► agent email (via waitUntil / Queue)
```

`brightwell-voice` is a **separate Worker bound to the same D1 database** as the website (builder's call). This keeps voice deploys from touching the site and leaves the site's request path alone.

### 5.2 Call flow

1. **Greeting** (bilingual, short): "Thanks for calling Brightwell Insurance. Gracias por llamar a Brightwell. I'm the agency's virtual assistant; this call is transcribed / soy la asistente virtual y esta llamada se transcribe. How can I help? ¿En qué le puedo ayudar?" From then on the assistant uses the caller's language.
2. **Intent:** new quote · talk to an agent / appointment · existing policy (claim, billing, change) · other.
3. **Branches**
   - *New quote:* gather lead fields, then `create_lead`, then offer an appointment (`check_availability` → `book_appointment`) or a callback at the time the caller prefers.
   - *Appointment:* identify the caller's need, run `check_availability` (agent who speaks the caller's language and handles that line of insurance), offer up to 3 slots, then `book_appointment`.
   - *Existing policy:* claims get the carrier claims number (from the `carriers` config) plus `take_message`. Billing and changes get `take_message`, or a transfer if it's business hours and the caller asks.
   - *Asks for a human / out of scope / upset caller:* during business hours `transferCall` to the agency line. Otherwise `take_message` and promise a callback the next business day.
4. **Close:** read back the key details (callback number, appointment time), say what happens next, end the call.

### 5.3 Tools (Worker endpoints)

| Tool | Input | Effect | Returns to assistant |
|---|---|---|---|
| `create_lead` | name, phone, email?, zip, insurance_type, notes, language, preferred_callback | Insert into `leads`. Phone normalized to E.164. Reuse the lead if the same phone already has an open lead in the last 30 days. | lead_id |
| `check_availability` | insurance_type, language, date_from?, appointment_kind (phone / office) | Pick eligible agents and call Graph `getSchedule` over the next 5 business days inside office hours | up to 3 slots `{slot_id, agent_first_name, start}` |
| `book_appointment` | slot_id, lead_id | Re-check the slot is still free, create a Graph event on the agent's calendar, insert into `appointments`, queue the confirmation email | confirmation text in the caller's language |
| `take_message` | name, phone, topic (claim/billing/change/other), body, is_policyholder, language | Insert into `messages`, queue an email to the shared inbox | ack |
| `transferCall` | (built-in) | Business-hours only. Destination from config. Transfer message in the caller's language. | — |

Every tool checks the Vapi secret header, validates its input, and responds within about 2 s. Emails are never sent inline.

### 5.4 Data (D1, additive migrations only)

- `leads`: extend the existing table. Add `source` (if missing), `language`, `call_id`. **The builder must read the current schema first and fit to it.**
- `calls`: id, vapi_call_id (unique), from_number, language, started_at, ended_at, outcome (lead / appointment / message / transfer / abandoned), summary, transcript, lead_id.
- `appointments`: id, lead_id, agent_id, start_at, end_at, kind, graph_event_id, status.
- `messages`: id, call_id, name, phone, topic, body, is_policyholder, language, status (new / handled), handled_by.
- `agents`: id, name, email, direct_phone, languages (json), lines_of_business (json), active, round_robin_cursor.
- Config (`wrangler` vars or a `settings` table): agency name, business hours and timezone (America/Los_Angeles), transfer number, shared inbox, carriers and their claims numbers, AI-disclosure greeting text (EN/ES).

### 5.5 Microsoft 365

- Entra app registration with application permissions `Calendars.ReadWrite` and `Mail.Send`, **limited by an Exchange application access policy** to the agents' mailboxes and the shared mailbox only.
- Availability comes from `getSchedule` across eligible agents. Booking creates the event on the agent's calendar with the caller as an attendee if an email was given. Before creating the event, the slot is checked again to prevent double booking.
- Emails are sent as the shared mailbox so they look like the agency and land in its Sent Items.
- Agent routing: an agent must speak the caller's language and handle the line of insurance. Among those, round-robin, choosing whoever has the earliest open slot.

### 5.6 Emails (bilingual templates)

- Caller confirmation: appointment time, agent first name, how they'll be contacted, how to reschedule (call the main line).
- Agent or shared inbox summary: caller, language, intent, AI summary, callback number, link to the lead or message.

### 5.7 Safety, privacy, quality

- The system prompt holds the anti-goals as hard rules, with scripted bilingual deflections such as "A licensed agent will go over pricing and coverage with you."
- The transcript is stored, but the assistant never asks for the sensitive fields in §2. If a caller volunteers them anyway, they are not saved in lead fields.
- Rate limits and caller checks: a repeat caller is greeted generically, never by policy details.
- Logs never include transcripts.

### 5.8 Testing

- Unit tests for every tool handler (validation, idempotency, double-booking race, timezone and business-hours math).
- Graph calls mocked in tests. One smoke script runs against a test M365 tenant or mailbox.
- A scripted call test sheet covering about 12 scenarios × 2 languages: quote, booking, claim, billing, asks for a human after hours, switches language mid-call, asks "how much would it cost?", volunteers an SSN, hangs up mid-booking. Run as Vapi web calls before any real number goes live.

## 6. Decided by Leandro

- The assistant is for one insurance agency, the same company as the Brightwell lead site (placeholder name for now).
- Phone first. Email in phase 1 is outbound only (confirmations and summaries). Answering the inbox is phase 2.
- Option 1: managed voice platform plus our own Worker.
- Vapi as the platform.
- The assistant answers every call; it transfers to staff during business hours when needed.
- No call recording.

## 7. Builder's calls (flagged for review)

- Retell as the fallback platform if Spanish quality falls short in testing.
- Use a fast, low-cost model for the assistant; the model is the largest per-minute cost.
- Microsoft 365 for calendars and email *(not yet confirmed)*.
- A separate `brightwell-voice` Worker sharing the website's D1.
- Emails sent through Graph from a shared mailbox, not Cloudflare Email Sending.
- Up to 3 slots offered within the next 5 business days. Lead dedupe window of 30 days.
- With recording off, the greeting still discloses the AI assistant and transcription (counsel to confirm wording).

## 8. Open, needed before go-live (not before building)

- Real agency name, business hours, agent roster (languages, lines of business), carriers and claims numbers.
- Phone number: new number on Vapi, or forward/port the agency's existing line.
