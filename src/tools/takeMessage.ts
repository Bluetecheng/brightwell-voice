import { z } from "zod";
import { messageNotice } from "../email";
import { t } from "../i18n";
import { normalizePhone, redactSensitive } from "../sanitize";
import { ToolError, type ToolHandler } from "../vapi";
import { LangSchema, parseArgs } from "./common";

const Args = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().optional(),
  topic: z.enum(["claim", "billing", "change", "cancel", "quote", "other"]),
  body: z.string().trim().min(1).max(2000),
  is_policyholder: z.boolean().default(false),
  carrier: z.string().max(100).optional(),
  language: LangSchema,
});

export const takeMessage: ToolHandler = async (raw, ctx) => {
  const a = parseArgs(Args, raw);
  const phone = normalizePhone(a.phone) ?? (a.phone ? null : normalizePhone(ctx.customerNumber));
  if (!phone) throw new ToolError(t(a.language, "bad_phone"));
  const body = redactSensitive(a.body);

  await ctx.db
    .prepare(`INSERT INTO messages (id, vapi_call_id, name, phone, topic, body, is_policyholder, language, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(crypto.randomUUID(), ctx.vapiCallId, a.name, phone, a.topic, body, a.is_policyholder ? 1 : 0, a.language, ctx.now.toISOString())
    .run();

  ctx.defer(ctx.graph.sendMail(ctx.cfg.sharedMailbox, messageNotice({
    cfg: ctx.cfg, name: a.name, phone, topic: a.topic, body, isPolicyholder: a.is_policyholder, lang: a.language,
  })));

  let say = t(a.language, "message_saved");
  if (a.topic === "claim" && a.carrier) {
    const match = Object.entries(ctx.cfg.carriers).find(([k]) => k.toLowerCase() === a.carrier!.trim().toLowerCase());
    if (match) say += " " + t(a.language, "claims_number", { carrier: match[0], number: match[1] });
  }
  return JSON.stringify({ ok: true, say });
};
