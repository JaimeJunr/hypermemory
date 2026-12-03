// Hook de comando do plugin (SessionStart e UserPromptSubmit): o cc-plugin-sec-default pula os hooks de mod
// (prompt.compose, classic.*) e deixa passar só o hook de comando, medido em 2026-11-20. JavaScript puro para
// rodar com o node, sem build: entrega as regras na abertura e, no primeiro prompt, o resumo que o mod preparou
// no session.start (session-flow.ts, prepareSummary).

import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Mesma marca de handoff-rules.ts (DELIVERED_MARK): a sessão seguinte só reaproveita resumo sem ela.
export const DELIVERED = "<!-- thinkback: entregue -->";
// Resumos gravados antes da troca de nome ainda levam esta marca e contam como entregues.
const LEGACY_DELIVERED = "<!-- hypermemory: entregue -->";
const SLUG_LIMIT = 200;
const RULES_PATH = join(dirname(fileURLToPath(import.meta.url)), "agent-rules.md");

// FNV-1a de 32 bits, igual a hashOf em handoff-rules.ts. @param {string} text
function hashOf(text) {
  let hash = 0x811c9dc5;
  for (const char of text) hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 0x01000193) >>> 0;
  return hash.toString(16).padStart(8, "0");
}

// Mesmo corte de projectSlug em handoff-rules.ts: caminho longo ganha hash para caber em 255 bytes. @param {string} cwd
function projectSlug(cwd) {
  const slug = cwd.replace(/[^A-Za-z0-9]/g, "-");
  return slug.length > SLUG_LIMIT ? `${slug.slice(0, SLUG_LIMIT)}-${hashOf(cwd)}` : slug;
}

/** Mesmo caminho que o mod grava (session-flow.ts, summaryFile). @param {string} home @param {string} cwd @param {string} sessionId */
export function summaryPath(home, cwd, sessionId) {
  return `${home}/.claude/thinkback/sessoes/${projectSlug(cwd)}/.resumo-${sessionId}.md`;
}

// Mesmo formato de formatEvent em events-rules.ts (v1): só campos da lista, só número, booleano ou palavra curta.
const EVENT_VERSION = 1;
const EVENT_FIELDS = ["source", "count", "carried", "candidates", "outcome", "delivered"];
const EVENT_WORD = /^[a-z0-9_.:-]{1,40}$/;

/** @param {unknown} value */
function isAllowed(value) {
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "string") return EVENT_WORD.test(value);
  return typeof value === "boolean";
}

/** @param {number} at @param {string} event @param {string} session @param {string} project @param {Record<string, unknown>} fields */
export function eventLine(at, event, session, project, fields) {
  /** @type {Record<string, unknown>} */
  const kept = {};
  for (const key of EVENT_FIELDS) if (isAllowed(fields[key])) kept[key] = fields[key];
  return JSON.stringify({ v: EVENT_VERSION, ts: new Date(at).toISOString(), event, session, project, ...kept });
}

/** Mesmo caminho de eventsPath("hook") em events-rules.ts. @param {string} home @param {string} sessionId */
export function eventsPath(home, sessionId) {
  return `${home}/.claude/thinkback/eventos/hook-${sessionId.replace(/[^A-Za-z0-9-]/g, "-")}.jsonl`;
}

// Falha ao registrar nunca trava a sessão: o registro é medição, não parte do fluxo.
/** @param {string} home @param {{ session_id: string, cwd: string }} input @param {string} event @param {Record<string, unknown>} fields */
function record(home, input, event, fields) {
  try {
    const path = eventsPath(home, input.session_id);
    mkdirSync(dirname(path), { recursive: true });
    appendFileSync(path, `${eventLine(Date.now(), event, input.session_id, projectSlug(input.cwd), fields)}\n`);
  } catch {
    // sem registro, a sessão segue igual
  }
}

/** @param {string} path @returns {string | undefined} */
function readOrUndefined(path) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

// O resumo vai uma vez só; a marca fica no arquivo, que continua lá para conferência.
/** @param {string} path @returns {string | undefined} */
function deliverOnce(path) {
  const text = readOrUndefined(path);
  if (text === undefined || text.startsWith(DELIVERED) || text.startsWith(LEGACY_DELIVERED)) return undefined;
  writeFileSync(path, `${DELIVERED}\n${text}`);
  return text;
}

/**
 * @param {{ hook_event_name: string, session_id: string, cwd: string, source?: string }} input
 * @param {string} home
 * @returns {string | undefined} o additionalContext, ou undefined para não acrescentar nada
 */
export function contextFor(input, home) {
  if (input.hook_event_name === "SessionStart") return readOrUndefined(RULES_PATH);
  if (input.hook_event_name !== "UserPromptSubmit") return undefined;
  return deliverOnce(summaryPath(home, input.cwd, input.session_id));
}

/**
 * Resposta do hook para a entrada crua do stdin: o JSON a imprimir, ou "" para não acrescentar nada.
 * @param {string} raw @param {string} home @returns {string}
 */
export function answer(raw, home) {
  try {
    const input = JSON.parse(raw);
    const context = contextFor(input, home);
    if (input.hook_event_name === "SessionStart") record(home, input, "hook.session_start", { source: input.source });
    if (input.hook_event_name === "UserPromptSubmit")
      record(home, input, "hook.prompt", { delivered: context !== undefined });
    if (context === undefined) return "";
    return JSON.stringify({ hookSpecificOutput: { hookEventName: input.hook_event_name, additionalContext: context } });
  } catch {
    return ""; // falha aqui nunca trava a sessão: o prompt segue sem o contexto
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  process.stdout.write(answer(readFileSync(0, "utf8"), process.env.HOME ?? ""));
