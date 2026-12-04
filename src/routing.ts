import type { Lang } from "./i18n";

export interface Agent {
  id: string;
  name: string;
  email: string;
  direct_phone: string | null;
  languages: string[];
  lines_of_business: string[];
  last_assigned_at: string | null;
}

interface AgentRow extends Omit<Agent, "languages" | "lines_of_business"> { languages: string; lines_of_business: string }

const parse = (r: AgentRow): Agent => ({ ...r, languages: JSON.parse(r.languages), lines_of_business: JSON.parse(r.lines_of_business) });

export async function getAgent(db: D1Database, id: string): Promise<Agent | null> {
  const r = await db.prepare("SELECT * FROM agents WHERE id = ? AND active = 1").bind(id).first<AgentRow>();
  return r ? parse(r) : null;
}

/** Active agents who speak `lang` and handle `insuranceType`, least-recently-assigned first. */
export async function eligibleAgents(db: D1Database, lang: Lang, insuranceType: string): Promise<Agent[]> {
  const { results } = await db.prepare("SELECT * FROM agents WHERE active = 1").all<AgentRow>();
  return results
    .map(parse)
    .filter((a) => a.languages.includes(lang))
    .filter((a) => a.lines_of_business.includes("all") || a.lines_of_business.includes(insuranceType))
    .sort((a, b) => (a.last_assigned_at ?? "").localeCompare(b.last_assigned_at ?? ""));
}
