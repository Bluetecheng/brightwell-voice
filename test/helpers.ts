import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { createApp } from "../src/index";
import type { GraphApi, MailMessage, NewEvent } from "../src/graph";
import type { Interval } from "../src/hours";

export class FakeGraph implements GraphApi {
  busy: Record<string, Interval[]> = {};
  events: { email: string; ev: NewEvent }[] = [];
  mail: { from: string; msg: MailMessage }[] = [];
  busyCalls: string[][] = [];
  failCreate = false;
  async getBusy(emails: string[]) {
    this.busyCalls.push(emails);
    return Object.fromEntries(emails.map((e) => [e.toLowerCase(), this.busy[e.toLowerCase()] ?? []]));
  }
  async createEvent(email: string, ev: NewEvent) {
    if (this.failCreate) throw new Error("graph down");
    this.events.push({ email, ev });
    return `evt-${this.events.length}`;
  }
  async sendMail(from: string, msg: MailMessage) { this.mail.push({ from, msg }); }
}

// Friday 2026-12-04 10:00 PST
export const FRI_10AM = new Date("2026-12-04T18:00:00Z");

export function app(graph: FakeGraph, now: Date = FRI_10AM) {
  return createApp({ graph: () => graph, now: () => now });
}

export async function post(a: ReturnType<typeof app>, path: string, body: unknown, secret = "test-secret") {
  const ctx = createExecutionContext();
  const res = await a.fetch(new Request(`https://voice.test${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  }), env, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

let n = 0;
export function toolCall(name: string, args: unknown, callId = "call-1", customer = "+17145550123") {
  return {
    message: {
      type: "tool-calls",
      call: { id: callId, customer: { number: customer } },
      toolCallList: [{ id: `tc-${++n}`, type: "function", function: { name, arguments: args } }],
    },
  };
}

/** Runs one tool and returns its parsed result (or the error string). */
export async function runTool(a: ReturnType<typeof app>, name: string, args: unknown, callId?: string) {
  const res = await post(a, "/vapi/tools", toolCall(name, args, callId));
  const body = (await res.json()) as { results: { toolCallId: string; result?: string; error?: string }[] };
  const r = body.results[0]!;
  return r.error !== undefined ? { error: r.error } : { result: JSON.parse(r.result!) };
}

export async function addAgent(a: { id: string; name: string; email: string; languages?: string[]; lines?: string[]; last?: string | null }) {
  await env.DB.prepare("INSERT INTO agents (id, name, email, languages, lines_of_business, last_assigned_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(a.id, a.name, a.email, JSON.stringify(a.languages ?? ["en"]), JSON.stringify(a.lines ?? ["all"]), a.last ?? null).run();
}
