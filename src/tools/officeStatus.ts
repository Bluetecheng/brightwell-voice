import { z } from "zod";
import { candidateSlots, formatSlot, isOpen } from "../hours";
import type { ToolHandler } from "../vapi";
import { LangSchema, parseArgs } from "./common";

const Args = z.object({ language: LangSchema });

/** Whether staff are in right now (live transfer allowed) and the local time. */
export const officeStatus: ToolHandler = async (raw, ctx) => {
  const a = parseArgs(Args, raw);
  const open = isOpen(ctx.now, ctx.cfg);
  const nextOpen = open ? null : candidateSlots(new Date(ctx.now.getTime() - ctx.cfg.minNoticeMinutes * 60_000), ctx.cfg, 1)[0]?.start;
  return JSON.stringify({
    open,
    transfer_allowed: open,
    local_time: formatSlot(ctx.now, a.language, ctx.cfg.timezone),
    next_open: nextOpen ? formatSlot(nextOpen, a.language, ctx.cfg.timezone) : null,
  });
};
