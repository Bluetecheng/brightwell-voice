import { describe, expect, it } from "vitest";
import { app, FakeGraph, runTool } from "./helpers";

describe("office_status", () => {
  it("open on a weekday morning", async () => {
    const r = await runTool(app(new FakeGraph(), new Date("2026-12-04T18:00:00Z")), "office_status", { language: "en" });
    expect(r.result).toMatchObject({ open: true, transfer_allowed: true, next_open: null });
  });
  it("closed on Saturday, next open Monday 9, in Spanish", async () => {
    const r = await runTool(app(new FakeGraph(), new Date("2026-12-05T18:00:00Z")), "office_status", { language: "es" });
    expect(r.result.open).toBe(false);
    expect(r.result.next_open).toMatch(/lunes.*9:00/);
  });
});
