import type { AgencyConfig } from "./config";
import type { Env } from "./env";
import type { GraphApi } from "./graph";

export interface ToolCall { id: string; name: string; args: unknown }

export interface ToolContext {
  env: Env;
  db: D1Database;
  cfg: AgencyConfig;
  graph: GraphApi;
  now: Date;
  vapiCallId: string | null;
  customerNumber: string | null;
  /** Run after the response is sent (emails). */
  defer(task: Promise<unknown>): void;
}

export type ToolHandler = (args: unknown, ctx: ToolContext) => Promise<string>;

/** Thrown by handlers for problems the assistant should hear about (goes to `error`). */
export class ToolError extends Error {}

interface RawToolCall { id: string; function?: { name?: string; arguments?: unknown } }

export function parseToolCalls(message: { toolCallList?: RawToolCall[] }): ToolCall[] {
  return (message.toolCallList ?? []).map((c) => {
    let args = c.function?.arguments ?? {};
    if (typeof args === "string") {
      try { args = JSON.parse(args); } catch { args = {}; }
    }
    return { id: c.id, name: c.function?.name ?? "", args };
  });
}

export type ToolResult = { toolCallId: string; result: string } | { toolCallId: string; error: string };

export function toolResponse(results: ToolResult[]): Response {
  return Response.json({ results });
}
