import { agentSummary } from "./email";
import type { ToolContext } from "./vapi";
import { redactSensitive } from "./sanitize";
import { leadUrl } from "./tools/common";

export interface EndOfCallReport {
  type: "end-of-call-report";
  startedAt?: string;
  endedAt?: string;
  endedReason?: string;
  call?: { id?: string };
  customer?: { number?: string };
  analysis?: { summary?: string };
  artifact?: { transcript?: string };
}

type Outcome = "appointment" | "lead" | "message" | "transfer" | "abandoned";

/** Store the call once (Vapi retries send the same report) and email a summary. Returns false for duplicates. */
export async function handleEndOfCall(msg: EndOfCallReport, ctx: ToolContext): Promise<boolean> {
  const vapiCallId = msg.call?.id;
  if (!vapiCallId) return false;
  const db = ctx.db;

  const lead = await db.prepare("SELECT id, language, assigned_agent_id FROM leads WHERE call_id = ? LIMIT 1")
    .bind(vapiCallId).first<{ id: string; language: string; assigned_agent_id: string | null }>();
  const appt = await db.prepare("SELECT agent_id FROM appointments WHERE vapi_call_id = ? AND status = 'booked' LIMIT 1")
    .bind(vapiCallId).first<{ agent_id: string }>();
  const message = await db.prepare("SELECT language FROM messages WHERE vapi_call_id = ? LIMIT 1")
    .bind(vapiCallId).first<{ language: string }>();

  const reason = msg.endedReason ?? "";
  const outcome: Outcome = appt ? "appointment" : lead ? "lead" : message ? "message"
    : /forward|transfer/i.test(reason) ? "transfer" : "abandoned";
  const language = lead?.language ?? message?.language ?? null;
  const summary = msg.analysis?.summary?.trim() || null;
  const fromNumber = msg.customer?.number ?? null;

  const ins = await db.prepare(`INSERT INTO calls (id, vapi_call_id, from_number, language, started_at, ended_at, ended_reason, outcome, summary, transcript, lead_id)
                                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(vapi_call_id) DO NOTHING`)
    .bind(crypto.randomUUID(), vapiCallId, fromNumber, language, msg.startedAt ?? null, msg.endedAt ?? null, reason || null,
      outcome, summary && redactSensitive(summary), redactSensitive(msg.artifact?.transcript) || null, lead?.id ?? null)
    .run();
  if (!ins.meta.changes) return false;

  // Messages already went to the shared inbox as their own email when they were taken.
  if (outcome === "message") return true;
  // Assigned agent gets the summary; otherwise the shared inbox.
  const agentId = appt?.agent_id ?? lead?.assigned_agent_id ?? null;
  const agent = agentId ? await db.prepare("SELECT email FROM agents WHERE id = ?").bind(agentId).first<{ email: string }>() : null;
  ctx.defer(ctx.graph.sendMail(ctx.cfg.sharedMailbox, agentSummary({
    cfg: ctx.cfg, to: agent?.email ?? ctx.cfg.sharedMailbox, fromNumber, outcome, lang: language,
    summary: summary && redactSensitive(summary), leadUrl: lead ? leadUrl(ctx.cfg.leadsBaseUrl, lead.id) : null,
    startedAt: msg.startedAt ?? null,
  })));
  return true;
}
