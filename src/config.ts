import type { Env } from "./env";

export type Weekday = "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat";
export interface DayHours { open: number; close: number } // minutes from local midnight

export interface AgencyConfig {
  agencyName: string;
  timezone: string;
  hours: Record<Weekday, DayHours | null>;
  appointmentMinutes: number;
  /** Earliest bookable slot is at least this many minutes from now. */
  minNoticeMinutes: number;
  sharedMailbox: string;
  transferNumber: string;
  leadsBaseUrl: string;
  carriers: Record<string, string>;
}

const DAYS: Weekday[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

function parseRange(s: string | undefined): DayHours | null {
  if (!s) return null;
  const m = /^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/.exec(s.trim());
  if (!m) throw new Error(`Bad BUSINESS_HOURS range: ${s}`);
  const open = Number(m[1]) * 60 + Number(m[2]);
  const close = Number(m[3]) * 60 + Number(m[4]);
  if (close <= open) throw new Error(`BUSINESS_HOURS close must be after open: ${s}`);
  return { open, close };
}

export function loadConfig(env: Env): AgencyConfig {
  const raw = JSON.parse(env.BUSINESS_HOURS || "{}") as Record<string, string>;
  const hours = Object.fromEntries(DAYS.map((d) => [d, parseRange(raw[d])])) as AgencyConfig["hours"];
  return {
    agencyName: env.AGENCY_NAME,
    timezone: env.TIMEZONE || "America/Los_Angeles",
    hours,
    appointmentMinutes: Number(env.APPOINTMENT_MINUTES || 30),
    minNoticeMinutes: 60,
    sharedMailbox: env.SHARED_MAILBOX,
    transferNumber: env.TRANSFER_NUMBER,
    leadsBaseUrl: env.LEADS_BASE_URL,
    carriers: JSON.parse(env.CARRIERS || "{}"),
  };
}
