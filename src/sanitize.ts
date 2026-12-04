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
