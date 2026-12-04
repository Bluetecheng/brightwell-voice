import { z } from "zod";
import { t } from "../i18n";
import { normalizePhone, redactSensitive } from "../sanitize";
import { ToolError, type ToolHandler } from "../vapi";
import { InsuranceType, LangSchema, parseArgs } from "./common";

const Args = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().optional(),
  email: z.string().trim().email().max(200).optional().or(z.literal("").transform(() => undefined)),
  zip: z.string().trim().regex(/^\d{5}$/).optional(),
  insurance_type: InsuranceType,
  notes: z.string().max(2000).optional(),
  preferred_callback: z.string().max(200).optional(),
  language: LangSchema,
});

const DEDUPE_DAYS = 30;

export const createLead: ToolHandler = async (raw, ctx) => {
  const a = parseArgs(Args, raw);
  const phone = normalizePhone(a.phone) ?? (a.phone ? null : normalizePhone(ctx.customerNumber));
  if (!phone) throw new ToolError(t(a.language, "bad_phone"));
  const notes = redactSensitive(a.notes) || null;

  const since = new Date(ctx.now.getTime() - DEDUPE_DAYS * 86_400_000).toISOString();
  const existing = await ctx.db
    .prepare("SELECT id, notes FROM leads WHERE phone = ? AND created_at >= ? AND status NOT IN ('closed','lost','won') ORDER BY created_at DESC LIMIT 1")
    .bind(phone, since)
    .first<{ id: string; notes: string | null }>();

  if (existing) {
    const merged = [existing.notes, notes && `[phone ${ctx.now.toISOString().slice(0, 10)}] ${a.insurance_type}: ${notes}`]
      .filter(Boolean).join("\n");
    await ctx.db
      .prepare("UPDATE leads SET notes = ?, email = COALESCE(email, ?), zip = COALESCE(zip, ?), call_id = COALESCE(?, call_id), language = ? WHERE id = ?")
      .bind(merged || null, a.email ?? null, a.zip ?? null, ctx.vapiCallId, a.language, existing.id)
      .run();
    return JSON.stringify({ ok: true, lead_id: existing.id, existing: true, say: t(a.language, "lead_updated") });
  }

  const id = crypto.randomUUID();
  await ctx.db
    .prepare(`INSERT INTO leads (id, created_at, name, phone, email, zip, insurance_type, notes, source, status, language, preferred_callback, call_id)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'phone', 'new', ?, ?, ?)`)
    .bind(id, ctx.now.toISOString(), a.name, phone, a.email ?? null, a.zip ?? null, a.insurance_type, notes,
      a.language, a.preferred_callback ?? null, ctx.vapiCallId)
    .run();
  return JSON.stringify({ ok: true, lead_id: id, say: t(a.language, "lead_saved") });
};
