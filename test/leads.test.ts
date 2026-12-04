import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { app, FakeGraph, runTool } from "./helpers";

describe("create_lead", () => {
  it("inserts a phone lead using caller ID when no phone is given", async () => {
    const r = await runTool(app(new FakeGraph()), "create_lead",
      { phone_confirmed: true, name: "Ana Pérez", zip: "92870", insurance_type: "home", notes: "new house", language: "es" });
    expect(r.result.ok).toBe(true);
    expect(r.result.say).toMatch(/guardé/);
    const row = await env.DB.prepare("SELECT * FROM leads WHERE id = ?").bind(r.result.lead_id).first<Record<string, string>>();
    expect(row).toMatchObject({ source: "phone", phone: "+17145550123", language: "es", call_id: "call-1", insurance_type: "home" });
  });

  it("reuses an open lead for the same phone within 30 days", async () => {
    const a = app(new FakeGraph());
    const first = await runTool(a, "create_lead", { phone_confirmed: true, name: "Bob", phone: "(714) 555-0199", insurance_type: "auto" });
    const second = await runTool(a, "create_lead", { phone_confirmed: true, name: "Bob", phone: "714.555.0199", insurance_type: "home", notes: "also home" });
    expect(second.result.lead_id).toBe(first.result.lead_id);
    expect(second.result.existing).toBe(true);
    const { n } = (await env.DB.prepare("SELECT count(*) n FROM leads WHERE phone = '+17145550199'").first<{ n: number }>())!;
    expect(n).toBe(1);
  });

  it("redacts ssn in notes", async () => {
    const r = await runTool(app(new FakeGraph()), "create_lead",
      { phone_confirmed: true, name: "Cy", phone: "714-555-0177", insurance_type: "life", notes: "my ssn is 123-45-6789" });
    const row = await env.DB.prepare("SELECT notes FROM leads WHERE id = ?").bind(r.result.lead_id).first<{ notes: string }>();
    expect(row!.notes).toBe("my ssn is [redacted]");
  });

  it("rejects an unusable phone number", async () => {
    const r = await runTool(app(new FakeGraph()), "create_lead", { phone_confirmed: true, name: "Di", phone: "55", insurance_type: "auto" });
    expect(r.error).toMatch(/phone number/);
  });
});
