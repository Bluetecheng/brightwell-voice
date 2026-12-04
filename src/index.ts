import { isAuthorized } from "./auth";
import { loadConfig } from "./config";
import type { Env } from "./env";
import { handleEndOfCall, type EndOfCallReport } from "./events";
import { graphFromEnv, type GraphApi } from "./graph";
import { createLead } from "./tools/createLead";
import { bookAppointment, checkAvailability } from "./tools/scheduling";
import { officeStatus } from "./tools/officeStatus";
import { takeMessage } from "./tools/takeMessage";
import { parseToolCalls, ToolError, toolResponse, type ToolContext, type ToolHandler, type ToolResult } from "./vapi";

export const TOOLS: Record<string, ToolHandler> = {
  create_lead: createLead,
  check_availability: checkAvailability,
  book_appointment: bookAppointment,
  take_message: takeMessage,
  office_status: officeStatus,
};

export interface AppDeps { graph?: (env: Env) => GraphApi; now?: () => Date }

interface VapiEnvelope {
  message?: {
    type?: string;
    toolCallList?: { id: string; function?: { name?: string; arguments?: unknown } }[];
    call?: { id?: string; customer?: { number?: string } };
    customer?: { number?: string };
  } & Record<string, unknown>;
}

export function createApp(deps: AppDeps = {}) {
  return {
    async fetch(req: Request, env: Env, ectx: ExecutionContext): Promise<Response> {
      const url = new URL(req.url);
      if (req.method === "GET" && url.pathname === "/health") return Response.json({ ok: true });
      if (req.method !== "POST" || !["/vapi/tools", "/vapi/events"].includes(url.pathname)) {
        return new Response("Not found", { status: 404 });
      }
      if (!isAuthorized(req, env.VAPI_SECRET)) return new Response("Unauthorized", { status: 401 });

      let body: VapiEnvelope;
      try { body = await req.json(); } catch { return new Response("Bad JSON", { status: 400 }); }
      const message = body.message ?? {};

      const ctx: ToolContext = {
        env, db: env.DB, cfg: loadConfig(env),
        graph: (deps.graph ?? graphFromEnv)(env),
        now: deps.now?.() ?? new Date(),
        vapiCallId: message.call?.id ?? null,
        customerNumber: message.call?.customer?.number ?? message.customer?.number ?? null,
        defer: (p) => ectx.waitUntil(p.catch((e) => console.error("deferred task failed", String(e)))),
      };

      if (url.pathname === "/vapi/events") {
        if (message.type === "end-of-call-report") await handleEndOfCall(message as unknown as EndOfCallReport, ctx);
        return Response.json({ ok: true });
      }

      // Vapi requires HTTP 200 with a result or error for every call.
      const results: ToolResult[] = await Promise.all(parseToolCalls(message).map(async (call): Promise<ToolResult> => {
        const handler = TOOLS[call.name];
        if (!handler) return { toolCallId: call.id, error: `Unknown tool: ${call.name}` };
        try {
          return { toolCallId: call.id, result: await handler(call.args, ctx) };
        } catch (e) {
          if (e instanceof ToolError) return { toolCallId: call.id, error: e.message };
          console.error("tool failed", call.name, String(e));
          return { toolCallId: call.id, error: "Something went wrong on our side. Take a message so an agent calls back." };
        }
      }));
      return toolResponse(results);
    },
  };
}

export default createApp();
