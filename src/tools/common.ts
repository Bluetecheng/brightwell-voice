import { z } from "zod";
import { t, type Lang } from "../i18n";
import { normalizePhone, normalizeSpokenEmail, speakPhone, spellEmail } from "../sanitize";
import { ToolError } from "../vapi";

export const LangSchema = z.enum(["en", "es"]).default("en");

export const INSURANCE_TYPES = [
  "auto", "home", "renters", "condo", "fire", "landlord", "commercial", "workers_comp",
  "commercial_auto", "umbrella", "motorcycle", "life", "health", "other",
] as const;
export const InsuranceType = z.enum(INSURANCE_TYPES);

/** Parse tool args; on failure throw a ToolError the assistant can act on, in the caller's language. */
export function parseArgs<S extends z.ZodTypeAny>(schema: S, args: unknown): z.output<S> {
  const r = schema.safeParse(args);
  if (r.success) return r.data;
  const lang: Lang = (args as { language?: string })?.language === "es" ? "es" : "en";
  const fields = [...new Set(r.error.issues.map((i) => i.path.join(".") || "input"))].join(", ");
  throw new ToolError(t(lang, "bad_input", { fields }));
}

export const leadUrl = (base: string, id: string) => `${base.replace(/\/$/, "")}/${id}`;


/**
 * Resolve the callback number and optional email, and require that the caller confirmed each.
 * Throws a ToolError telling the assistant exactly what to read back.
 */
export function confirmedContact(
  a: { phone?: string; phone_confirmed?: boolean; email?: string; email_confirmed?: boolean; language: Lang },
  customerNumber: string | null,
): { phone: string; email: string | undefined } {
  const phone = a.phone ? normalizePhone(a.phone) : normalizePhone(customerNumber);
  if (!phone) throw new ToolError(t(a.language, "bad_phone"));
  if (!a.phone_confirmed) throw new ToolError(t(a.language, "confirm_phone", { phone: speakPhone(phone) }));
  const email = normalizeSpokenEmail(a.email);
  if (email !== undefined) {
    if (!z.string().email().max(200).safeParse(email).success) throw new ToolError(t(a.language, "bad_email"));
    if (!a.email_confirmed) throw new ToolError(t(a.language, "confirm_email", { email: spellEmail(email, a.language) }));
  }
  return { phone, email };
}
