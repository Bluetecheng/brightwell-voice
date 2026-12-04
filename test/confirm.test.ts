import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { normalizeSpokenEmail, spellEmail } from "../src/sanitize";
import { app, FakeGraph, runTool } from "./helpers";

describe("phone and email confirmation", () => {
  it("won't save a lead until the phone is confirmed, and says what to read back", async () => {
    const r = await runTool(app(new FakeGraph()), "create_lead",
      { name: "Paz", insurance_type: "auto", language: "es" }, "call-c1");
    expect(r.error).toMatch(/Todavía no se guardó.*714-555-0123/);
    const row = await env.DB.prepare("SELECT id FROM leads WHERE call_id = 'call-c1'").first();
    expect(row).toBeNull();
  });

  it("won't save until the email is confirmed, and spells it back", async () => {
    const r = await runTool(app(new FakeGraph()), "create_lead",
      { name: "Paz", phone_confirmed: true, email: "paz.r at gmail dot com", insurance_type: "auto" }, "call-c2");
    expect(r.error).toMatch(/Spell the email back.*p a z dot r at gmail dot com/);
  });

  it("saves the normalized email once both are confirmed", async () => {
    const r = await runTool(app(new FakeGraph()), "create_lead", {
      name: "Paz", phone: "714 555 0400", phone_confirmed: true,
      email: "Paz.R arroba Gmail punto com", email_confirmed: true, insurance_type: "auto", language: "es",
    }, "call-c3");
    expect(r.result.ok).toBe(true);
    const row = await env.DB.prepare("SELECT email, phone FROM leads WHERE id = ?").bind(r.result.lead_id).first();
    expect(row).toEqual({ email: "paz.r@gmail.com", phone: "+17145550400" });
  });

  it("asks to re-spell an incomplete email", async () => {
    const r = await runTool(app(new FakeGraph()), "create_lead",
      { name: "Paz", phone_confirmed: true, email: "paz at gmail", email_confirmed: true, insurance_type: "auto" });
    expect(r.error).toMatch(/doesn't look complete/);
  });

  it("messages need a confirmed phone too", async () => {
    const g = new FakeGraph();
    const r = await runTool(app(g), "take_message", { name: "Ned", topic: "billing", body: "bill" }, "call-c4");
    expect(r.error).toMatch(/Read the number back.*714-555-0123/);
    expect(g.mail).toHaveLength(0);
  });

  it("spoken email helpers", () => {
    expect(normalizeSpokenEmail("john underscore doe at work dot co")).toBe("john_doe@work.co");
    expect(spellEmail("ana.p@gmail.com", "es")).toBe("a n a punto p arroba gmail punto com");
  });
});
