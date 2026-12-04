import type { AgencyConfig } from "./config";
import type { MailMessage } from "./graph";
import { formatSlot } from "./hours";
import type { Lang } from "./i18n";

export const esc = (s: string | null | undefined) =>
  (s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const wrap = (body: string) =>
  `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.5;color:#1f2937">${body}</div>`;

export function callerConfirmation(p: {
  cfg: AgencyConfig; lang: Lang; to: string; name: string; agentFirstName: string;
  start: Date; kind: "phone" | "office"; phone: string;
}): MailMessage {
  const when = formatSlot(p.start, p.lang, p.cfg.timezone);
  const agency = esc(p.cfg.agencyName);
  if (p.lang === "es") {
    return {
      to: [p.to],
      subject: `Su cita con ${p.cfg.agencyName}: ${when}`,
      html: wrap(`<p>Hola ${esc(p.name)}:</p>
<p>Su cita con <b>${esc(p.agentFirstName)}</b> de ${agency} quedó confirmada para el <b>${esc(when)}</b>.</p>
<p>${p.kind === "phone" ? `Le llamaremos al ${esc(p.phone)}.` : "Le esperamos en nuestra oficina."}</p>
<p>Si necesita cambiar la cita, llame a nuestra línea principal al ${esc(p.cfg.transferNumber)}.</p>
<p>Gracias,<br>${agency}</p>`),
    };
  }
  return {
    to: [p.to],
    subject: `Your appointment with ${p.cfg.agencyName}: ${when}`,
    html: wrap(`<p>Hi ${esc(p.name)},</p>
<p>Your appointment with <b>${esc(p.agentFirstName)}</b> at ${agency} is confirmed for <b>${esc(when)}</b>.</p>
<p>${p.kind === "phone" ? `We'll call you at ${esc(p.phone)}.` : "We'll see you at our office."}</p>
<p>To reschedule, call our main line at ${esc(p.cfg.transferNumber)}.</p>
<p>Thank you,<br>${agency}</p>`),
  };
}

export function appointmentEventHtml(p: { name: string; phone: string; email: string | null; insuranceType: string; notes: string | null; lang: Lang; leadUrl: string }): string {
  return wrap(`<p><b>${esc(p.name)}</b> · ${esc(p.phone)}${p.email ? ` · ${esc(p.email)}` : ""}</p>
<p>Insurance: ${esc(p.insuranceType)} · Caller language: <b>${p.lang === "es" ? "Spanish" : "English"}</b></p>
<p>${esc(p.notes)}</p>
<p><a href="${esc(p.leadUrl)}">Open lead</a></p>
<p style="color:#6b7280">Booked by the phone assistant.</p>`);
}

export function messageNotice(p: {
  cfg: AgencyConfig; name: string; phone: string; topic: string; body: string;
  isPolicyholder: boolean; lang: Lang;
}): MailMessage {
  return {
    to: [p.cfg.sharedMailbox],
    subject: `Phone message (${p.topic})${p.lang === "es" ? " [Spanish]" : ""}: ${p.name}`,
    html: wrap(`<p><b>${esc(p.name)}</b> · ${esc(p.phone)} · ${p.isPolicyholder ? "existing policyholder" : "not a policyholder"}</p>
<p>Topic: <b>${esc(p.topic)}</b> · Caller language: <b>${p.lang === "es" ? "Spanish" : "English"}</b></p>
<blockquote style="border-left:3px solid #d1d5db;margin:0;padding-left:12px">${esc(p.body)}</blockquote>
<p style="color:#6b7280">Taken by the phone assistant. Please call back within one business day.</p>`),
  };
}

export function agentSummary(p: {
  cfg: AgencyConfig; to: string; fromNumber: string | null; outcome: string; lang: string | null;
  summary: string | null; leadUrl: string | null; startedAt: string | null;
}): MailMessage {
  const lang = p.lang === "es" ? "Spanish" : p.lang === "en" ? "English" : "unknown";
  return {
    to: [p.to],
    subject: `Call summary: ${p.outcome} · ${p.fromNumber ?? "unknown caller"}`,
    html: wrap(`<p>Caller: <b>${esc(p.fromNumber ?? "unknown")}</b> · Language: ${lang} · Outcome: <b>${esc(p.outcome)}</b></p>
${p.startedAt ? `<p>Started: ${esc(formatSlot(new Date(p.startedAt), "en", p.cfg.timezone))}</p>` : ""}
<p>${esc(p.summary || "No summary was produced for this call.")}</p>
${p.leadUrl ? `<p><a href="${esc(p.leadUrl)}">Open lead</a></p>` : ""}`),
  };
}
