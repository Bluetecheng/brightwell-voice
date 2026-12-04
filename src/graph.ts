import type { Env } from "./env";
import type { Interval } from "./hours";

export interface MailMessage { to: string[]; subject: string; html: string }
export interface NewEvent { subject: string; html: string; start: Date; end: Date; location?: string }

/** The slice of Microsoft Graph this Worker uses. Tests pass a fake. */
export interface GraphApi {
  /** Busy (non-free) intervals per mailbox between from and to. */
  getBusy(emails: string[], from: Date, to: Date): Promise<Record<string, Interval[]>>;
  /** Creates an event on the mailbox's calendar, returns the event id. */
  createEvent(email: string, ev: NewEvent): Promise<string>;
  sendMail(from: string, msg: MailMessage): Promise<void>;
}

const GRAPH = "https://graph.microsoft.com/v1.0";
let cachedToken: { value: string; expires: number; key: string } | null = null;

async function token(env: Env): Promise<string> {
  const key = `${env.GRAPH_TENANT_ID}:${env.GRAPH_CLIENT_ID}`;
  if (cachedToken && cachedToken.key === key && cachedToken.expires > Date.now() + 60_000) return cachedToken.value;
  const res = await fetch(`https://login.microsoftonline.com/${env.GRAPH_TENANT_ID}/oauth2/v2.0/token`, {
    method: "POST",
    body: new URLSearchParams({
      client_id: env.GRAPH_CLIENT_ID,
      client_secret: env.GRAPH_CLIENT_SECRET,
      scope: "https://graph.microsoft.com/.default",
      grant_type: "client_credentials",
    }),
  });
  if (!res.ok) throw new Error(`Graph token failed: ${res.status}`);
  const body = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { value: body.access_token, expires: Date.now() + body.expires_in * 1000, key };
  return body.access_token;
}

const utc = (d: Date) => ({ dateTime: d.toISOString().replace("Z", ""), timeZone: "UTC" });
const parseUtc = (s: string) => new Date(s.endsWith("Z") ? s : `${s}Z`);

export function graphFromEnv(env: Env): GraphApi {
  async function call(path: string, init: RequestInit = {}): Promise<Response> {
    const res = await fetch(`${GRAPH}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${await token(env)}`,
        "content-type": "application/json",
        prefer: 'outlook.timezone="UTC"',
        ...(init.headers ?? {}),
      },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw new Error(`Graph ${init.method ?? "GET"} ${path} failed: ${res.status} ${await res.text()}`);
    return res;
  }

  return {
    async getBusy(emails, from, to) {
      const res = await call(`/users/${encodeURIComponent(env.SHARED_MAILBOX)}/calendar/getSchedule`, {
        method: "POST",
        body: JSON.stringify({ schedules: emails, startTime: utc(from), endTime: utc(to), availabilityViewInterval: 30 }),
      });
      const body = (await res.json()) as {
        value: { scheduleId: string; error?: unknown; scheduleItems?: { status: string; start: { dateTime: string }; end: { dateTime: string } }[] }[];
      };
      const out: Record<string, Interval[]> = {};
      for (const s of body.value) {
        // A mailbox we can't read is treated as fully busy, never as free.
        if (s.error || !s.scheduleItems) { out[s.scheduleId.toLowerCase()] = [{ start: from, end: to }]; continue; }
        out[s.scheduleId.toLowerCase()] = s.scheduleItems
          .filter((i) => i.status !== "free")
          .map((i) => ({ start: parseUtc(i.start.dateTime), end: parseUtc(i.end.dateTime) }));
      }
      return out;
    },
    async createEvent(email, ev) {
      const res = await call(`/users/${encodeURIComponent(email)}/events`, {
        method: "POST",
        body: JSON.stringify({
          subject: ev.subject,
          body: { contentType: "HTML", content: ev.html },
          start: utc(ev.start),
          end: utc(ev.end),
          ...(ev.location ? { location: { displayName: ev.location } } : {}),
          isReminderOn: true,
          reminderMinutesBeforeStart: 15,
        }),
      });
      return ((await res.json()) as { id: string }).id;
    },
    async sendMail(from, msg) {
      await call(`/users/${encodeURIComponent(from)}/sendMail`, {
        method: "POST",
        body: JSON.stringify({
          message: {
            subject: msg.subject,
            body: { contentType: "HTML", content: msg.html },
            toRecipients: msg.to.map((address) => ({ emailAddress: { address } })),
          },
          saveToSentItems: true,
        }),
      });
    },
  };
}
