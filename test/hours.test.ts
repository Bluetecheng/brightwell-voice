import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config";
import { candidateSlots, formatSlot, freeSlots, isOpen } from "../src/hours";
import { env } from "cloudflare:test";

const cfg = loadConfig(env);

describe("hours", () => {
  it("Friday 4:45 pm: next slot is Monday 9:00 PST", () => {
    const slots = candidateSlots(new Date("2026-12-05T00:45:00Z"), cfg);
    expect(slots[0]!.start.toISOString()).toBe("2026-12-07T17:00:00.000Z");
  });
  it("respects one hour notice", () => {
    const slots = candidateSlots(new Date("2026-12-04T18:10:00Z"), cfg); // Fri 10:10
    expect(slots[0]!.start.toISOString()).toBe("2026-12-04T19:30:00.000Z"); // 11:30
  });
  it("closed on weekends", () => {
    expect(isOpen(new Date("2026-12-05T18:00:00Z"), cfg)).toBe(false);
    expect(isOpen(new Date("2026-12-04T18:00:00Z"), cfg)).toBe(true);
  });
  it("handles the DST change (2027-03-14)", () => {
    const slots = candidateSlots(new Date("2027-03-13T01:30:00Z"), cfg); // Fri Mar 12 5:30 pm PST
    expect(slots[0]!.start.toISOString()).toBe("2027-03-15T16:00:00.000Z"); // Mon 9:00 PDT
  });
  it("5 business days of 16 slots each", () => {
    expect(candidateSlots(new Date("2026-12-06T18:00:00Z"), cfg)).toHaveLength(5 * 16);
  });
  it("busy block removes overlapping slots", () => {
    const c = candidateSlots(new Date("2026-12-06T18:00:00Z"), cfg).slice(0, 6); // Mon 9:00..11:30
    const free = freeSlots(c, [{ start: new Date("2026-12-07T18:00:00Z"), end: new Date("2026-12-07T19:00:00Z") }]);
    expect(free.map((s) => s.start.toISOString())).not.toContain("2026-12-07T18:00:00.000Z");
    expect(free).toHaveLength(4);
  });
  it("formats in Spanish", () => {
    expect(formatSlot(new Date("2026-12-07T17:00:00Z"), "es", cfg.timezone)).toMatch(/lunes.*diciembre.*9:00/);
  });
});
