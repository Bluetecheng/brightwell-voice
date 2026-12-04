#!/usr/bin/env node
// Upserts the Vapi function tools and the assistant from vapi/*.json.
// Dry run by default; pass --apply to write. Required env: VAPI_API_KEY, WORKER_URL,
// VAPI_CREDENTIAL_ID, VOICE_ID. Optional: AGENCY_NAME, TRANSFER_NUMBER, VAPI_MODEL, VAPI_MODEL_PROVIDER,
// VOICE_PROVIDER (default 11labs), VOICE_MODEL (default eleven_multilingual_v2; set to "" for providers without models).
import { readFileSync } from "node:fs";

const apply = process.argv.includes("--apply");
const API = "https://api.vapi.ai";
const env = {
  AGENCY_NAME: "Brightwell Insurance",
  TRANSFER_NUMBER: "+17143252629",
  VAPI_MODEL: "gpt-4.1-mini",
  VAPI_MODEL_PROVIDER: "openai",
  VOICE_PROVIDER: "11labs",
  VOICE_MODEL: "eleven_multilingual_v2",
  ...process.env,
};
for (const k of ["VAPI_API_KEY", "WORKER_URL", "VAPI_CREDENTIAL_ID", "VOICE_ID"]) {
  if (!env[k] && apply) { console.error(`Missing ${k}`); process.exit(1); }
}

const fill = (s) => s.replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => (k in env ? env[k] : m));

async function vapi(method, path, body) {
  if (!apply && method !== "GET") { console.log(`[dry-run] ${method} ${path}`); return { id: `dry-${path}` }; }
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { authorization: `Bearer ${env.VAPI_API_KEY}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

const existingTools = env.VAPI_API_KEY ? await vapi("GET", "/tool") : [];
const toolIds = [];
for (const tool of JSON.parse(readFileSync("vapi/tools.json", "utf8"))) {
  tool.server = { url: `${env.WORKER_URL}/vapi/tools`, credentialId: env.VAPI_CREDENTIAL_ID };
  const found = existingTools.find((t) => t.type === "function" && t.function?.name === tool.function.name);
  const saved = found
    ? await vapi("PATCH", `/tool/${found.id}`, { function: tool.function, server: tool.server })
    : await vapi("POST", "/tool", tool);
  console.log(`${found ? "updated" : "created"} tool ${tool.function.name} → ${saved.id}`);
  toolIds.push(saved.id);
}

const prompt = fill(readFileSync("vapi/system-prompt.md", "utf8"));
const assistant = JSON.parse(fill(readFileSync("vapi/assistant.json", "utf8")).replace('"{{TOOL_IDS}}"', JSON.stringify(toolIds)));
if (!assistant.voice.model) delete assistant.voice.model;
for (const k of ["VAPI_API_KEY", "VOICE_ID"]) {
  if (apply && /[<>]/.test(env[k] ?? "")) { console.error(`${k} still has a <placeholder>; paste the real value.`); process.exit(1); }
}
assistant.model.messages[0].content = prompt;

const existing = env.VAPI_API_KEY ? (await vapi("GET", "/assistant")).find((a) => a.name === assistant.name) : null;
const saved = existing ? await vapi("PATCH", `/assistant/${existing.id}`, assistant) : await vapi("POST", "/assistant", assistant);
console.log(`${existing ? "updated" : "created"} assistant "${assistant.name}" → ${saved.id}`);
if (!apply) console.log("\nDry run only. Re-run with --apply to write to Vapi.");
