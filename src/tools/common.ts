import { z } from "zod";
import { t, type Lang } from "../i18n";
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
