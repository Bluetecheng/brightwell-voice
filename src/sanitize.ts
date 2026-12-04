/** Normalize a US-centric phone number to E.164, or null if it can't be one. */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+")) {
    if (digits.startsWith("1")) return digits.length === 11 ? `+${digits}` : null;
    return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  }
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

const SSN = /\b\d{3}[ -]\d{2}[ -]\d{4}\b/g;
// Digit runs allowing single space/dash/dot separators.
const DIGIT_RUN = /\d(?:[ .-]?\d)+/g;

/**
 * Remove sensitive numbers callers volunteer: SSN-shaped values, bare 9-digit
 * runs (SSN / routing numbers) and runs of 12+ digits (cards, bank accounts).
 * 10–11 digit runs are kept because they are usually phone numbers.
 */
export function redactSensitive(text: string | null | undefined): string {
  if (!text) return "";
  return text.replace(SSN, "[redacted]").replace(DIGIT_RUN, (run) => {
    const n = run.replace(/\D/g, "").length;
    return n === 9 || n >= 12 ? "[redacted]" : run;
  });
}

const SPOKEN: [RegExp, string][] = [
  [/\s+(at|arroba)\s+/gi, "@"],
  [/\s+(dot|punto)\s+/gi, "."],
  [/\s+(underscore|guion bajo|guión bajo)\s+/gi, "_"],
  [/\s+(dash|hyphen|guion|guión)\s+/gi, "-"],
];

/** Turn a transcribed email ("ana at example dot com", "ana arroba gmail punto com") into a plain address. */
export function normalizeSpokenEmail(raw: string | null | undefined): string | undefined {
  if (!raw || !raw.trim()) return undefined;
  let s = ` ${raw.trim().toLowerCase()} `;
  for (const [re, rep] of SPOKEN) s = s.replace(re, rep);
  return s.replace(/\s+/g, "");
}

/** "+17145550123" → "714-555-0123" for read-back. */
export function speakPhone(e164: string): string {
  const d = e164.replace(/\D/g, "");
  return d.length === 11 && d.startsWith("1") ? `${d.slice(1, 4)}-${d.slice(4, 7)}-${d.slice(7)}` : e164;
}

/** "ana.p@gmail.com" → "a n a dot p at gmail dot com" (en) / "… punto … arroba …" (es). */
export function spellEmail(email: string, lang: "en" | "es"): string {
  const [user = "", domain = ""] = email.split("@");
  const dot = lang === "es" ? "punto" : "dot";
  const at = lang === "es" ? "arroba" : "at";
  const spell = (s: string) => s.split("").map((c) => (c === "." ? dot : c === "_" ? (lang === "es" ? "guion bajo" : "underscore") : c === "-" ? (lang === "es" ? "guion" : "dash") : c)).join(" ");
  return `${spell(user)} ${at} ${domain.split(".").join(` ${dot} `)}`;
}
