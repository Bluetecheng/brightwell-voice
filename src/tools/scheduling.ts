import { z } from "zod";
import { appointmentEventHtml, callerConfirmation } from "../email";
import { candidateSlots, formatSlot, freeSlots, overlaps, zonedTime, type Interval } from "../hours";
import { t, type Lang } from "../i18n";
import { eligibleAgents, getAgent, type Agent } from "../routing";
import { ToolError, type ToolContext, type ToolHandler } from "../vapi";
import { InsuranceType, LangSchema, leadUrl, parseArgs } from "./common";

export interface OfferedSlot { slot_id: string; agent_first_name: string; start: string; spoken: string }

const SPREAD_MS = 2 * 60 * 60_000; // offered slots are at least 2 hours apart
const MAX_OFFERED = 3;

const b64url = (s: string) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (s: string) => atob(s.replace(/-/g, "+").replace(/_/g, "/"));
export const encodeSlot = (agentId: string, start: Date) => b64url(`${agentId}|${start.toISOString()}`);
export function decodeSlot(id: string): { agentId: string; start: Date } | null {
  try {
    const [agentId, iso] = unb64url(id).split("|");
    const start = new Date(iso ?? "");
    return agentId && !Number.isNaN(start.getTime()) ? { agentId, start } : null;
  } catch { return null; }
}

const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;

/** Busy time per agent from Graph plus bookings we've already written (covers Graph lag). */
async function busyFor(ctx: ToolContext, agents: Agent[], from: Date, to: Date): Promise<Map<string, Interval[]>> {
  const graphBusy = await ctx.graph.getBusy(agents.map((a) => a.email), from, to);
  const { results } = await ctx.db
    .prepare(`SELECT agent_id, start_at, end_at FROM appointments WHERE status = 'booked' AND start_at < ? AND end_at > ?
              AND agent_id IN (${agents.map(() => "?").join(",")})`)
    .bind(to.toISOString(), from.toISOString(), ...agents.map((a) => a.id))
    .all<{ agent_id: string; start_at: string; end_at: string }>();
  const map = new Map<string, Interval[]>();
  for (const a of agents) map.set(a.id, [...(graphBusy[a.email.toLowerCase()] ?? [])]);
  for (const r of results) map.get(r.agent_id)?.push({ start: new Date(r.start_at), end: new Date(r.end_at) });
  return map;
}

function startOfLocalDate(ymd: string, tz: string): Date {
  const [y, m, d] = ymd.split("-").map(Number) as [number, number, number];
  return zonedTime(y, m, d, 0, tz);
}

/** Up to 3 open slots, least-recently-assigned agent first at each time. */
export async function findSlots(ctx: ToolContext, lang: Lang, insuranceType: string, dateFrom?: string):
  Promise<{ slots: OfferedSlot[] } | { reason: "no_agents" | "no_slots" }> {
  const agents = await eligibleAgents(ctx.db, lang, insuranceType);
  if (agents.length === 0) return { reason: "no_agents" };

  let from = ctx.now;
  if (dateFrom) {
    const requested = startOfLocalDate(dateFrom, ctx.cfg.timezone);
    const maxAhead = new Date(ctx.now.getTime() + 60 * 86_400_000); // bookings validate up to ~45 business days out
    if (requested > from && requested < maxAhead) from = requested;
  }
  const candidates = candidateSlots(from, ctx.cfg).filter((c) => c.start.getTime() >= ctx.now.getTime() + ctx.cfg.minNoticeMinutes * 60_000);
  if (candidates.length === 0) return { reason: "no_slots" };

  const busy = await busyFor(ctx, agents, candidates[0]!.start, candidates[candidates.length - 1]!.end);
  const freeByAgent = new Map(agents.map((a) => [a.id, freeSlots(candidates, busy.get(a.id) ?? [])]));

  const offered: OfferedSlot[] = [];
  let lastStart = -Infinity;
  for (const c of candidates) {
    if (offered.length >= MAX_OFFERED) break;
    if (c.start.getTime() - lastStart < SPREAD_MS) continue;
    const agent = agents.find((a) => freeByAgent.get(a.id)!.some((s) => s.start.getTime() === c.start.getTime()));
    if (!agent) continue;
    offered.push({
      slot_id: encodeSlot(agent.id, c.start),
      agent_first_name: firstName(agent.name),
      start: c.start.toISOString(),
      spoken: formatSlot(c.start, lang, ctx.cfg.timezone),
    });
    lastStart = c.start.getTime();
  }
  return offered.length ? { slots: offered } : { reason: "no_slots" };
}

const listOf = (slots: OfferedSlot[]) => slots.map((s) => `${s.spoken} (${s.agent_first_name})`).join("; ");

const AvailabilityArgs = z.object({
  insurance_type: InsuranceType,
  language: LangSchema,
  date_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const checkAvailability: ToolHandler = async (raw, ctx) => {
  const a = parseArgs(AvailabilityArgs, raw);
  const r = await findSlots(ctx, a.language, a.insurance_type, a.date_from);
  if ("reason" in r) return JSON.stringify({ ok: false, slots: [], say: t(a.language, r.reason) });
  return JSON.stringify({ ok: true, slots: r.slots, say: t(a.language, "slots_offer", { list: listOf(r.slots) }) });
};

const BookArgs = z.object({
  slot_id: z.string().min(4),
  lead_id: z.string().min(1),
  kind: z.enum(["phone", "office"]).default("phone"),
  language: LangSchema,
});

interface LeadRow { id: string; name: string; phone: string; email: string | null; insurance_type: string; notes: string | null }

async function takenResponse(ctx: ToolContext, lang: Lang, insuranceType: string): Promise<string> {
  const r = await findSlots(ctx, lang, insuranceType);
  if ("reason" in r) return JSON.stringify({ ok: false, taken: true, slots: [], say: t(lang, r.reason) });
  return JSON.stringify({ ok: false, taken: true, slots: r.slots, say: t(lang, "slot_taken", { list: listOf(r.slots) }) });
}

export const bookAppointment: ToolHandler = async (raw, ctx) => {
  const a = parseArgs(BookArgs, raw);
  const lang = a.language;
  const lead = await ctx.db.prepare("SELECT id, name, phone, email, insurance_type, notes FROM leads WHERE id = ?").bind(a.lead_id).first<LeadRow>();
  if (!lead) throw new ToolError(t(lang, "unknown_lead"));

  const slot = decodeSlot(a.slot_id);
  const agent = slot && (await getAgent(ctx.db, slot.agentId));
  // Only slots this system could have offered: on the grid, in hours, in the future.
  const valid = slot && agent && candidateSlots(ctx.now, ctx.cfg, 45).some((c) => c.start.getTime() === slot.start.getTime());
  if (!slot || !agent || !valid) return takenResponse(ctx, lang, lead.insurance_type);

  const end = new Date(slot.start.getTime() + ctx.cfg.appointmentMinutes * 60_000);
  const busy = (await busyFor(ctx, [agent], slot.start, end)).get(agent.id) ?? [];
  if (busy.some((b) => overlaps(b, { start: slot.start, end }))) return takenResponse(ctx, lang, lead.insurance_type);

  const apptId = crypto.randomUUID();
  try {
    await ctx.db
      .prepare(`INSERT INTO appointments (id, lead_id, agent_id, start_at, end_at, kind, vapi_call_id, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(apptId, lead.id, agent.id, slot.start.toISOString(), end.toISOString(), a.kind, ctx.vapiCallId, ctx.now.toISOString())
      .run();
  } catch (e) {
    if (String(e).includes("UNIQUE")) return takenResponse(ctx, lang, lead.insurance_type);
    throw e;
  }

  let eventId: string;
  try {
    eventId = await ctx.graph.createEvent(agent.email, {
      subject: `${a.kind === "phone" ? "Call" : "Office visit"}: ${lead.name} (${lead.insurance_type})${lang === "es" ? " [ES]" : ""}`,
      html: appointmentEventHtml({
        name: lead.name, phone: lead.phone, email: lead.email, insuranceType: lead.insurance_type,
        notes: lead.notes, lang, leadUrl: leadUrl(ctx.cfg.leadsBaseUrl, lead.id),
      }),
      start: slot.start, end,
      location: a.kind === "phone" ? `Phone: ${lead.phone}` : undefined,
    });
  } catch (e) {
    await ctx.db.prepare("DELETE FROM appointments WHERE id = ?").bind(apptId).run();
    console.error("createEvent failed", String(e));
    throw new ToolError(t(lang, "booking_failed"));
  }

  const nowIso = ctx.now.toISOString();
  await ctx.db.batch([
    ctx.db.prepare("UPDATE appointments SET graph_event_id = ? WHERE id = ?").bind(eventId, apptId),
    ctx.db.prepare("UPDATE leads SET assigned_agent_id = ?, status = 'appointment' WHERE id = ?").bind(agent.id, lead.id),
    ctx.db.prepare("UPDATE agents SET last_assigned_at = ? WHERE id = ?").bind(nowIso, agent.id),
  ]);

  const agentFirst = firstName(agent.name);
  if (lead.email) {
    ctx.defer(ctx.graph.sendMail(ctx.cfg.sharedMailbox, callerConfirmation({
      cfg: ctx.cfg, lang, to: lead.email, name: lead.name, agentFirstName: agentFirst,
      start: slot.start, kind: a.kind, phone: lead.phone,
    })));
  }
  const contact = a.kind === "phone"
    ? t(lang, "booked_contact_phone", { agent: agentFirst, phone: lead.phone })
    : t(lang, "booked_contact_office");
  const say = [t(lang, "booked", { agent: agentFirst, when: formatSlot(slot.start, lang, ctx.cfg.timezone), contact }),
    lead.email ? t(lang, "booked_email") : ""].filter(Boolean).join(" ");
  return JSON.stringify({ ok: true, appointment_id: apptId, say });
};
