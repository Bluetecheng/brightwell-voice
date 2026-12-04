import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { decodeSlot } from "../src/tools/scheduling";
import { addAgent, app, FakeGraph, runTool } from "./helpers";

// Saturday 2026-12-05 10:00 PST: first candidate is Monday 9:00.
const SAT = new Date("2026-12-05T18:00:00Z");
const MON_9 = "2026-12-07T17:00:00.000Z";

beforeAll(async () => {
  await addAgent({ id: "maria", name: "María López", email: "maria@b.example", languages: ["en", "es"], lines: ["all"], last: "2026-01-02" });
  await addAgent({ id: "tom", name: "Tom Reed", email: "tom@b.example", languages: ["en"], lines: ["auto", "home"], last: "2026-01-01" });
  await addAgent({ id: "kim", name: "Kim Park", email: "kim@b.example", languages: ["en"], lines: ["commercial"], last: null });
});

async function newLead(a: ReturnType<typeof app>, phone: string, type = "auto", language = "en", email?: string) {
  const r = await runTool(a, "create_lead", { phone_confirmed: true, name: "Test Caller", phone, insurance_type: type, language, email, email_confirmed: true });
  return r.result.lead_id as string;
}

describe("check_availability", () => {
  it("only asks agents who match language and line of business", async () => {
    const g = new FakeGraph();
    await runTool(app(g, SAT), "check_availability", { insurance_type: "auto", language: "es" });
    expect(g.busyCalls[0]).toEqual(["maria@b.example"]);
  });

  it("offers up to 3 slots, earliest first, at least 2 hours apart, least-recently-assigned agent first", async () => {
    const r = await runTool(app(new FakeGraph(), SAT), "check_availability", { insurance_type: "auto", language: "en" });
    const slots = r.result.slots as { slot_id: string; start: string; agent_first_name: string }[];
    expect(slots).toHaveLength(3);
    expect(slots.map((s) => s.start)).toEqual([MON_9, "2026-12-07T19:00:00.000Z", "2026-12-07T21:00:00.000Z"]);
    expect(slots[0]!.agent_first_name).toBe("Tom");
    expect(decodeSlot(slots[0]!.slot_id)).toEqual({ agentId: "tom", start: new Date(MON_9) });
  });

  it("falls to another agent when the first is busy", async () => {
    const g = new FakeGraph();
    g.busy["tom@b.example"] = [{ start: new Date(MON_9), end: new Date("2026-12-07T18:00:00Z") }];
    const r = await runTool(app(g, SAT), "check_availability", { insurance_type: "auto", language: "en" });
    expect(r.result.slots[0]).toMatchObject({ start: MON_9, agent_first_name: "María" });
  });

  it("no matching agents → take a message", async () => {
    await env.DB.prepare("UPDATE agents SET active = 0 WHERE id = 'maria'").run();
    const r = await runTool(app(new FakeGraph(), SAT), "check_availability", { insurance_type: "commercial", language: "es" });
    await env.DB.prepare("UPDATE agents SET active = 1 WHERE id = 'maria'").run();
    expect(r.result.ok).toBe(false);
    expect(r.result.say).toMatch(/Tome un mensaje/);
  });

  it("honors a requested start date", async () => {
    const r = await runTool(app(new FakeGraph(), SAT), "check_availability", { insurance_type: "auto", language: "en", date_from: "2026-12-10" });
    expect(r.result.slots[0].start).toBe("2026-12-10T17:00:00.000Z");
  });
});

describe("book_appointment", () => {
  it("books, creates the calendar event, assigns the lead and emails the caller in Spanish", async () => {
    const g = new FakeGraph();
    const a = app(g, SAT);
    const leadId = await newLead(a, "714-555-0201", "home", "es", "ana@example.com");
    const avail = await runTool(a, "check_availability", { insurance_type: "home", language: "es" });
    const slot = avail.result.slots[0];
    const r = await runTool(a, "book_appointment", { slot_id: slot.slot_id, lead_id: leadId, language: "es" }, "call-book");
    expect(r.result.ok).toBe(true);
    expect(r.result.say).toMatch(/Quedó agendado con María.*lunes/);
    expect(g.events).toHaveLength(1);
    expect(g.events[0]!.email).toBe("maria@b.example");
    const lead = await env.DB.prepare("SELECT assigned_agent_id, status FROM leads WHERE id = ?").bind(leadId).first();
    expect(lead).toEqual({ assigned_agent_id: "maria", status: "appointment" });
    expect(g.mail).toHaveLength(1);
    expect(g.mail[0]!.msg).toMatchObject({ to: ["ana@example.com"] });
    expect(g.mail[0]!.msg.subject).toMatch(/Su cita/);
  });

  it("rejects a slot that became busy and offers fresh ones", async () => {
    const g = new FakeGraph();
    const a = app(g, SAT);
    const leadId = await newLead(a, "714-555-0202");
    const avail = await runTool(a, "check_availability", { insurance_type: "auto", language: "en", date_from: "2026-12-08" });
    const slot = avail.result.slots[0];
    const { agentId, start } = decodeSlot(slot.slot_id)!;
    g.busy[`${agentId}@b.example`] = [{ start, end: new Date(start.getTime() + 30 * 60_000) }];
    const r = await runTool(a, "book_appointment", { slot_id: slot.slot_id, lead_id: leadId });
    expect(r.result).toMatchObject({ ok: false, taken: true });
    expect(r.result.slots.length).toBeGreaterThan(0);
    expect(g.events).toHaveLength(0);
  });

  it("never double-books the same agent and time", async () => {
    const a = app(new FakeGraph(), SAT);
    const l1 = await newLead(a, "714-555-0203");
    const l2 = await newLead(a, "714-555-0204");
    const avail = await runTool(a, "check_availability", { insurance_type: "auto", language: "en", date_from: "2026-12-09" });
    const slotId = avail.result.slots[0].slot_id;
    const [r1, r2] = await Promise.all([
      runTool(a, "book_appointment", { slot_id: slotId, lead_id: l1 }),
      runTool(a, "book_appointment", { slot_id: slotId, lead_id: l2 }),
    ]);
    const oks = [r1, r2].filter((r) => r.result?.ok).length;
    expect(oks).toBe(1);
    const { agentId, start } = decodeSlot(slotId)!;
    const { n } = (await env.DB.prepare("SELECT count(*) n FROM appointments WHERE agent_id = ? AND start_at = ? AND status='booked'")
      .bind(agentId, start.toISOString()).first<{ n: number }>())!;
    expect(n).toBe(1);
  });

  it("rejects a made-up slot", async () => {
    const a = app(new FakeGraph(), SAT);
    const leadId = await newLead(a, "714-555-0205");
    const fake = btoa("tom|2026-12-07T17:07:00.000Z");
    const r = await runTool(a, "book_appointment", { slot_id: fake, lead_id: leadId });
    expect(r.result.taken).toBe(true);
  });

  it("undoes the booking when the calendar write fails", async () => {
    const g = new FakeGraph();
    const a = app(g, SAT);
    const leadId = await newLead(a, "714-555-0206");
    const avail = await runTool(a, "check_availability", { insurance_type: "auto", language: "en", date_from: "2026-12-11" });
    g.failCreate = true;
    const r = await runTool(a, "book_appointment", { slot_id: avail.result.slots[0].slot_id, lead_id: leadId });
    expect(r.error).toMatch(/couldn't finish booking/);
    const { n } = (await env.DB.prepare("SELECT count(*) n FROM appointments WHERE lead_id = ?").bind(leadId).first<{ n: number }>())!;
    expect(n).toBe(0);
  });

  it("unknown lead", async () => {
    const r = await runTool(app(new FakeGraph(), SAT), "book_appointment", { slot_id: "abcd", lead_id: "nope" });
    expect(r.error).toMatch(/create_lead first/);
  });
});
