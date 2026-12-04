import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { addAgent, app, FakeGraph, post, runTool } from "./helpers";

const report = (callId: string, extra: Record<string, unknown> = {}) => ({
  message: {
    type: "end-of-call-report",
    startedAt: "2026-12-04T18:00:00.000Z",
    endedAt: "2026-12-04T18:03:00.000Z",
    endedReason: "customer-ended-call",
    call: { id: callId },
    customer: { number: "+17145550300" },
    analysis: { summary: "Caller wants auto insurance. SSN 123-45-6789 mentioned." },
    artifact: { transcript: "AI: Hi\nUser: my ssn is 123456789" },
    ...extra,
  },
});

describe("end-of-call-report", () => {
  it("stores the call with redacted summary/transcript and emails the shared inbox for an unassigned lead", async () => {
    const g = new FakeGraph();
    const a = app(g);
    await runTool(a, "create_lead", { phone_confirmed: true, name: "Gus", phone: "714-555-0300", insurance_type: "auto" }, "call-ev1");
    g.mail = [];
    expect((await post(a, "/vapi/events", report("call-ev1"))).status).toBe(200);
    const row = await env.DB.prepare("SELECT * FROM calls WHERE vapi_call_id = 'call-ev1'").first<Record<string, string>>();
    expect(row).toMatchObject({ outcome: "lead", language: "en", from_number: "+17145550300" });
    expect(row!.summary).not.toMatch(/6789/);
    expect(row!.transcript).not.toMatch(/123456789/);
    expect(g.mail).toHaveLength(1);
    expect(g.mail[0]!.msg.to).toEqual(["office@brightwell.example"]);
    expect(g.mail[0]!.msg.html).toMatch(/Open lead/);
  });

  it("dedupes on call id", async () => {
    const g = new FakeGraph();
    const a = app(g);
    await post(a, "/vapi/events", report("call-ev2"));
    await post(a, "/vapi/events", report("call-ev2"));
    const { n } = (await env.DB.prepare("SELECT count(*) n FROM calls WHERE vapi_call_id = 'call-ev2'").first<{ n: number }>())!;
    expect(n).toBe(1);
    expect(g.mail).toHaveLength(1);
  });

  it("sends the summary to the agent who got the appointment", async () => {
    await addAgent({ id: "zoe", name: "Zoe Ray", email: "zoe@b.example", languages: ["en"], lines: ["all"] });
    const g = new FakeGraph();
    const a = app(g, new Date("2026-12-05T18:00:00Z"));
    const lead = await runTool(a, "create_lead", { phone_confirmed: true, name: "Hal", phone: "714-555-0301", insurance_type: "umbrella" }, "call-ev3");
    const avail = await runTool(a, "check_availability", { insurance_type: "umbrella", language: "en" }, "call-ev3");
    await runTool(a, "book_appointment", { slot_id: avail.result.slots[0].slot_id, lead_id: lead.result.lead_id }, "call-ev3");
    g.mail = [];
    await post(a, "/vapi/events", report("call-ev3"));
    const row = await env.DB.prepare("SELECT outcome FROM calls WHERE vapi_call_id = 'call-ev3'").first();
    expect(row).toEqual({ outcome: "appointment" });
    expect(g.mail[0]!.msg.to).toEqual(["zoe@b.example"]);
  });

  it("message calls don't send a second email", async () => {
    const g = new FakeGraph();
    const a = app(g);
    await runTool(a, "take_message", { phone_confirmed: true, name: "Ivy", topic: "billing", body: "bill" }, "call-ev4");
    await post(a, "/vapi/events", report("call-ev4"));
    expect(g.mail).toHaveLength(1);
    const row = await env.DB.prepare("SELECT outcome FROM calls WHERE vapi_call_id = 'call-ev4'").first();
    expect(row).toEqual({ outcome: "message" });
  });

  it("transfer and abandoned outcomes", async () => {
    const a = app(new FakeGraph());
    await post(a, "/vapi/events", report("call-ev5", { endedReason: "assistant-forwarded-call" }));
    await post(a, "/vapi/events", report("call-ev6"));
    const rows = await env.DB.prepare("SELECT vapi_call_id, outcome FROM calls WHERE vapi_call_id IN ('call-ev5','call-ev6') ORDER BY vapi_call_id").all();
    expect(rows.results).toEqual([{ vapi_call_id: "call-ev5", outcome: "transfer" }, { vapi_call_id: "call-ev6", outcome: "abandoned" }]);
  });
});
