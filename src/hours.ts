import type { AgencyConfig, Weekday } from "./config";
import type { Lang } from "./i18n";

export interface Interval { start: Date; end: Date }

const WEEKDAYS: Weekday[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MIN = 60_000;

interface LocalParts { year: number; month: number; day: number; hour: number; minute: number; weekday: Weekday }

function localParts(d: Date, tz: string): LocalParts {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", weekday: "short",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return {
    year: Number(p.year), month: Number(p.month), day: Number(p.day),
    hour: Number(p.hour), minute: Number(p.minute),
    weekday: String(p.weekday).toLowerCase().slice(0, 3) as Weekday,
  };
}

/** Offset (ms) of `tz` from UTC at instant `d`. */
function tzOffset(d: Date, tz: string): number {
  const p = localParts(d, tz);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(d.getTime() / MIN) * MIN;
}

/** The UTC instant of local wall-clock time y-m-d + minutes in `tz` (DST-safe for business hours). */
export function zonedTime(y: number, m: number, d: number, minutes: number, tz: string): Date {
  const guess = Date.UTC(y, m - 1, d, 0, minutes);
  let utc = guess - tzOffset(new Date(guess), tz);
  utc = guess - tzOffset(new Date(utc), tz);
  return new Date(utc);
}

export function isOpen(now: Date, cfg: AgencyConfig): boolean {
  const p = localParts(now, cfg.timezone);
  const h = cfg.hours[p.weekday];
  const mins = p.hour * 60 + p.minute;
  return !!h && mins >= h.open && mins < h.close;
}

/** All appointment slots in the next `businessDays` open days, starting at least minNotice from now. */
export function candidateSlots(now: Date, cfg: AgencyConfig, businessDays = 5): Interval[] {
  const out: Interval[] = [];
  const earliest = now.getTime() + cfg.minNoticeMinutes * MIN;
  const today = localParts(now, cfg.timezone);
  let daysWithSlots = 0;
  for (let i = 0; i < businessDays * 3 + 7 && daysWithSlots < businessDays; i++) {
    // Calendar arithmetic on the local date, independent of DST.
    const cal = new Date(Date.UTC(today.year, today.month - 1, today.day + i));
    const weekday = WEEKDAYS[cal.getUTCDay()]!;
    const h = cfg.hours[weekday];
    if (!h) continue;
    let any = false;
    for (let m = h.open; m + cfg.appointmentMinutes <= h.close; m += cfg.appointmentMinutes) {
      const start = zonedTime(cal.getUTCFullYear(), cal.getUTCMonth() + 1, cal.getUTCDate(), m, cfg.timezone);
      if (start.getTime() < earliest) continue;
      out.push({ start, end: new Date(start.getTime() + cfg.appointmentMinutes * MIN) });
      any = true;
    }
    if (any) daysWithSlots++;
  }
  return out;
}

export function overlaps(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end;
}

export function freeSlots(candidates: Interval[], busy: Interval[]): Interval[] {
  return candidates.filter((c) => !busy.some((b) => overlaps(c, b)));
}

export function formatSlot(d: Date, lang: Lang, tz: string): string {
  return new Intl.DateTimeFormat(lang === "es" ? "es-US" : "en-US", {
    timeZone: tz, weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit",
  }).format(d);
}
