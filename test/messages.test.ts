import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { app, FakeGraph, runTool } from "./helpers";

describe("take_message", () => {
  it("stores the message and emails the shared inbox", async () => {
    const g = new FakeGraph();
    const r = await runTool(app(g), "take_message",
      { phone_confirmed: true, name: "Eva", topic: "billing", body: "question about my bill", is_policyholder: true });
    expect(r.result.ok).toBe(true);
    const row = await env.DB.prepare("SELECT * FROM messages WHERE vapi_call_id = 'call-1'").first<Record<string, unknown>>();
    expect(row).toMatchObject({ name: "Eva", topic: "billing", is_policyholder: 1, phone: "+17145550123" });
    expect(g.mail).toHaveLength(1);
    expect(g.mail[0]!.msg.to).toEqual(["office@brightwell.example"]);
  });

  it("gives the carrier claims number for claims, in Spanish", async () => {
    const r = await runTool(app(new FakeGraph()), "take_message",
      { phone_confirmed: true, name: "Luis", topic: "claim", body: "choque", carrier: "example mutual", language: "es" });
    expect(r.result.say).toMatch(/reclamos de Example Mutual.*\+18005550111/);
  });
});
