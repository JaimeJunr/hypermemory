// Registro de eventos dos hooks do Thinkback: uma linha JSON por evento, para medir se o mod funciona.
// Só entra o que está na lista abaixo e só como número, booleano ou palavra curta de [a-z0-9_.:-]: texto de
// conversa e segredo não cabem por construção. O mesmo formato está duplicado em inject-context.mjs (JS puro,
// sem import), com teste que exige que os dois lados batam; mude os dois juntos e suba EVENT_VERSION se o
// formato mudar de forma incompatível: o `thinkback status` lê todas as versões.

export const EVENT_VERSION: number = 1;
const FIELDS: readonly string[] = ["source", "count", "carried", "candidates", "outcome", "delivered"];
const WORD: RegExp = /^[a-z0-9_.:-]{1,40}$/;

export type EventName =
  | "session.start"
  | "handoffs.picked"
  | "haiku.summary"
  | "haiku.capture"
  | "summary.prepared"
  | "checkpoint.written"
  | "hook.session_start"
  | "hook.prompt";

export type EventFields = Readonly<Record<string, string | number | boolean>>;

function isAllowed(value: unknown): value is string | number | boolean {
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "string") return WORD.test(value);
  return typeof value === "boolean";
}

export function formatEvent(
  at: number,
  event: EventName,
  session: string,
  project: string,
  fields: EventFields,
): string {
  const kept: Record<string, string | number | boolean> = {};
  for (const key of FIELDS) {
    const value: unknown = fields[key];
    if (isAllowed(value)) kept[key] = value;
  }
  return JSON.stringify({ v: EVENT_VERSION, ts: new Date(at).toISOString(), event, session, project, ...kept });
}

// Um arquivo por escritor e sessão: o mod (fs.write, sem append) e o hook de comando (appendFileSync) nunca
// regravam o arquivo um do outro, e duas sessões não disputam o mesmo.
export function eventsPath(home: string, writer: "mod" | "hook", sessionId: string): string {
  return `${home}/.claude/thinkback/eventos/${writer}-${sessionId.replace(/[^A-Za-z0-9-]/g, "-")}.jsonl`;
}
