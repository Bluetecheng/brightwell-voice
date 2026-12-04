import { createExecutionContext, env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { app, FakeGraph, post, toolCall } from "./helpers";

describe("router and auth", () => {
  it("health is open", async () => {
    const res = await app(new FakeGraph()).fetch(new Request("https://v/health"), env, createExecutionContext());
    expect(res.status).toBe(200);
  });

  it("rejects missing or wrong secret", async () => {
    const a = app(new FakeGraph());
    const none = await a.fetch(new Request("https://v/vapi/tools", { method: "POST", body: "{}" }), env, createExecutionContext());
    expect(none.status).toBe(401);
    expect((await post(a, "/vapi/tools", {}, "nope")).status).toBe(401);
  });

  it("accepts the legacy X-Vapi-Secret header", async () => {
    const res = await app(new FakeGraph()).fetch(new Request("https://v/vapi/events", {
      method: "POST", headers: { "x-vapi-secret": "test-secret" }, body: JSON.stringify({ message: { type: "status-update" } }),
    }), env, createExecutionContext());
    expect(res.status).toBe(200);
  });

  it("unknown tool returns an error entry with HTTP 200", async () => {
    const res = await post(app(new FakeGraph()), "/vapi/tools", toolCall("launch_rocket", {}));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { results: { error?: string }[] };
    expect(body.results[0]!.error).toMatch(/Unknown tool/);
  });

  it("parses string arguments", async () => {
    const res = await post(app(new FakeGraph()), "/vapi/tools",
      toolCall("create_lead", JSON.stringify({ phone_confirmed: true, name: "Ana", insurance_type: "auto", language: "es" })));
    const body = (await res.json()) as { results: { result?: string }[] };
    expect(JSON.parse(body.results[0]!.result!).ok).toBe(true);
  });

  it("invalid args come back as a spoken-friendly error in the caller's language", async () => {
    const res = await post(app(new FakeGraph()), "/vapi/tools", toolCall("create_lead", { language: "es" }));
    const body = (await res.json()) as { results: { error?: string }[] };
    expect(body.results[0]!.error).toMatch(/Faltan.*name.*insurance_type/);
  });
});
