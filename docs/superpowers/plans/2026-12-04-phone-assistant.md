# Brightwell Bilingual Phone Assistant Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Cloudflare Worker (`brightwell-voice`) that serves Vapi's tool calls and end-of-call reports for an English/Spanish insurance-agency phone assistant, plus the Vapi assistant config that uses it.

**Architecture:** Vapi owns the phone number and the live conversation. Function tools POST `tool-calls` webhooks to `POST /vapi/tools`, and Vapi sends `end-of-call-report` to `POST /vapi/events`. The Worker validates, writes to the shared Brightwell D1, talks to Microsoft Graph for calendars and mail, and returns `{results:[{toolCallId,result|error}]}` with HTTP 200. Emails go out through `ctx.waitUntil`.

**Tech Stack:** TypeScript, Cloudflare Workers, D1, Wrangler, Vitest + `@cloudflare/vitest-pool-workers`, Zod, Microsoft Graph (client-credentials).

**Spec:** `docs/superpowers/specs/2026-12-04-phone-assistant-design.md`

## Global Constraints

- Every tool responds HTTP 200 in under about 2 s. `result`/`error` are flat strings. Never send email inline.
- Auth: `Authorization: Bearer <VAPI_SECRET>` (or legacy `X-Vapi-Secret: <VAPI_SECRET>`), compared in constant time. Otherwise return 401.
- Languages: `en` | `es`. Every caller-facing string (tool results, emails, transfer messages) exists in both.
- Never store SSN, DOB, driver's license, card or bank numbers in lead or message fields. Strip digit runs of 9 or more (outside the phone field) and SSN patterns from free text.
- Timezone `America/Los_Angeles`. Business hours come from config. Slots: up to 3, within the next 5 business days, 30-minute appointments.
- D1 migrations are additive only. `leads` is created with `IF NOT EXISTS`, and new columns are added in a separate migration, so the site's schema wins when it exists.
- No call recording: `recordingEnabled: false` in the assistant config.

## Review Focus

1. Two callers grab the same slot at the same moment → the second booking gets "that time was just taken" with fresh slots, never a double booking (Task 5 test `rejects a slot that became busy`).
2. Vapi retries the end-of-call report → stored once, one summary email (Task 6 test `dedupes on call id`).
3. Caller says their phone number in a messy form ("(714) 555-0123", "714.555.0123", "+1 714…") → normalized to E.164. Garbage is rejected with a spoken-friendly error (Task 2 tests).
4. A call near closing time, on a weekend, or across a DST change → slots fall only inside business hours in local time (Task 4 tests, including the 2027-03-14 DST date).
5. A caller volunteers an SSN in the notes → it's redacted before it's stored (Task 3 test `redacts ssn in notes`).

---

### Task 1: Scaffold, config, auth, router
**Files:** `package.json`, `tsconfig.json`, `wrangler.jsonc`, `vitest.config.ts`, `src/index.ts`, `src/env.ts`, `src/auth.ts`, `src/config.ts`, `src/vapi.ts`, `test/auth.test.ts`, `test/router.test.ts`
**Produces:** `Env` type; `isAuthorized(req: Request, secret: string): boolean`; `loadConfig(env): AgencyConfig`; `parseToolCalls(body): ToolCall[]`; `toolResponse(results): Response`; `ToolHandler = (args: unknown, ctx: ToolContext) => Promise<string>`.
- [ ] Tests: 401 without/with a wrong secret; Bearer and X-Vapi-Secret both accepted; unknown tool name → `error` entry; a throwing handler → `error` entry and still HTTP 200; `GET /health` → 200.
- [ ] Implement, run, commit.

### Task 2: Phone and text sanitizing
**Files:** `src/sanitize.ts`, `test/sanitize.test.ts`
**Produces:** `normalizePhone(raw: string): string | null` (US default, E.164); `redactSensitive(text: string): string`.
- [ ] Tests: the messy formats from Review Focus #3 → `+17145550123`; `"12"` → null; SSN `123-45-6789` and a 16-digit run → `[redacted]`.
- [ ] Implement, run, commit.

### Task 3: Migrations + `create_lead` + `take_message`
**Files:** `migrations/0001_voice.sql`, `migrations/0002_leads_voice_columns.sql`, `src/tools/createLead.ts`, `src/tools/takeMessage.ts`, `src/i18n.ts`, `test/leads.test.ts`, `test/messages.test.ts`
**Produces:** tables `leads`, `calls`, `appointments`, `messages`, `agents`; `t(lang, key, vars)`; handlers `create_lead`, `take_message`.
- [ ] Tests: lead inserted with `source='phone'`; same phone with an open lead in the last 30 days → same id; `redacts ssn in notes`; message inserted and an email queued to the shared inbox; the result string is in Spanish when `language:'es'`.
- [ ] Implement, run, commit.

### Task 4: Hours and slot math
**Files:** `src/hours.ts`, `test/hours.test.ts`
**Produces:** `candidateSlots(now: Date, cfg: AgencyConfig, days=5): {start: Date,end: Date}[]`; `isOpen(now, cfg): boolean`; `freeSlots(candidates, busy: Interval[]): Interval[]`; `formatSlot(d: Date, lang)`.
- [ ] Tests: Friday 4:45 pm → the next slot is Monday 9:00; weekend → closed; slots on 2027-03-15 are 9:00 PDT; a busy 10:00–11:00 block removes two slots.
- [ ] Implement, run, commit.

### Task 5: Graph client + routing + `check_availability` + `book_appointment`
**Files:** `src/graph.ts`, `src/routing.ts`, `src/tools/checkAvailability.ts`, `src/tools/bookAppointment.ts`, `test/booking.test.ts`
**Produces:** `interface GraphApi { getBusy(emails, from, to): Promise<Record<string, Interval[]>>; createEvent(email, ev): Promise<string>; sendMail(from, msg): Promise<void> }`; `graphFromEnv(env): GraphApi` (token cached); `eligibleAgents(db, lang, insuranceType)`; slot ids are base64url of `agentId|startISO`.
- [ ] Tests (fake GraphApi): only agents matching language and line are asked; up to 3 slots, earliest first, spread across agents; booking inserts an appointment, calls createEvent and queues the caller confirmation; `rejects a slot that became busy`; no agents → a message-taking fallback string.
- [ ] Implement, run, commit.

### Task 6: End-of-call report + agent summary email
**Files:** `src/events.ts`, `src/email.ts`, `test/events.test.ts`
**Produces:** `handleEndOfCall(msg, env, ctx)`; `outcomeFrom(messages)`; email builders `callerConfirmation`, `agentSummary`, `messageNotice`.
- [ ] Tests: report stored in `calls` with summary/transcript/outcome; `dedupes on call id`; the summary email goes to the lead's assigned agent, otherwise the shared inbox; non-report events → 200 no-op.
- [ ] Implement, run, commit.

### Task 7: Vapi assistant config + push script + test-call sheet + README
**Files:** `vapi/assistant.json`, `vapi/system-prompt.md`, `scripts/push-assistant.mjs`, `docs/test-calls.md`, `README.md`
- [ ] The assistant: Deepgram nova-3 `multi`, a multilingual voice, a fast model, `recordingEnabled:false`, bilingual first message with the AI/transcription disclosure, the 4 function tools pointing at `${WORKER_URL}/vapi/tools` with `credentialId`, transferCall to the agency number with EN/ES messages, `serverMessages:["end-of-call-report"]`.
- [ ] The push script renders the prompt from config, then upserts the tools and assistant through the Vapi API (dry-run by default).
- [ ] Verify: `npm test` all green, `npx tsc --noEmit` clean, `wrangler deploy --dry-run` builds.
