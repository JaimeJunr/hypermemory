// Relatório do `thinkback status`: junta o que a memória, os handoffs e o registro de eventos já guardam, sem
// gravar nada. As entradas chegam lidas (report-cli.ts) para o teste rodar sem disco.

import { EVENT_VERSION } from "../mod/hooks/events-rules";
import { type AgingInput, findStale, type StaleMemory } from "./aging";
import { isMapping, splitFrontmatter } from "./frontmatter";
import { INDEX_LINE_LIMIT } from "./indexes";
import { markdownLines } from "./markdown";

export interface ReportInput {
  readonly now: Date;
  readonly staleDays: number;
  readonly handoffs: readonly { readonly file: string; readonly content: string }[];
  readonly memories: readonly AgingInput[];
  readonly events: readonly string[];
}

type Counts = Record<string, number>;

export interface Report {
  readonly handoffsByStatus: Counts;
  readonly handoffsByDay: Counts;
  readonly eventCounts: Counts;
  readonly eventsSkipped: number;
  readonly summariesDelivered: number;
  readonly haikuOutcomes: Counts;
  readonly candidatesSuggested: number;
  readonly candidatesPromoted: number;
  readonly logByWeek: Counts;
  readonly indexLines: number;
  readonly stale: readonly StaleMemory[];
  readonly staleDays: number;
}

const LOG_LINE: RegExp = /^(\d{4}-\d{2}-\d{2}) \| /;
const RESERVED: RegExp = /^(MEMORY|LOG)\.md$|^index-/;

function bump(counts: Counts, key: string, by: number = 1): void {
  counts[key] = (counts[key] ?? 0) + by;
}

function metadataOf(content: string): Readonly<Record<string, unknown>> {
  const { yaml } = splitFrontmatter(content);
  if (yaml === undefined) return {};
  try {
    const parsed: unknown = Bun.YAML.parse(yaml);
    return isMapping(parsed) && isMapping(parsed.metadata) ? parsed.metadata : {};
  } catch {
    return {};
  }
}

// Semana ISO 8601 (a quinta-feira da semana decide o ano).
export function isoWeek(day: string): string {
  const date: Date = new Date(`${day}T00:00:00Z`);
  const weekday: number = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - weekday + 3);
  const year: number = date.getUTCFullYear();
  const dayOfYear: number = Math.round((date.getTime() - Date.UTC(year, 0, 1)) / 86_400_000);
  const week: number = Math.floor(dayOfYear / 7) + 1;
  return `${year}-W${String(week).padStart(2, "0")}`;
}

function countHandoffs(input: ReportInput, report: { byStatus: Counts; byDay: Counts }): void {
  for (const { file, content } of input.handoffs) {
    const status: unknown = metadataOf(content).status;
    bump(report.byStatus, typeof status === "string" && status !== "" ? status : "sem-status");
    const day: string | undefined = /^handoff-(\d{4}-\d{2}-\d{2})/.exec(file)?.[1];
    if (day !== undefined) bump(report.byDay, day);
  }
}

interface EventTotals {
  counts: Counts;
  skipped: number;
  delivered: number;
  haiku: Counts;
  suggested: number;
}

function parseEvent(line: string): Record<string, unknown> | undefined {
  try {
    const parsed: unknown = JSON.parse(line);
    const known: boolean = isMapping(parsed) && typeof parsed.v === "number" && parsed.v <= EVENT_VERSION;
    return known && isMapping(parsed) && typeof parsed.event === "string" ? { ...parsed } : undefined;
  } catch {
    return undefined;
  }
}

function tally(totals: EventTotals, event: Record<string, unknown>): void {
  const name: string = String(event.event);
  bump(totals.counts, name);
  if (name === "hook.prompt" && event.delivered === true) totals.delivered += 1;
  if (name.startsWith("haiku.") && typeof event.outcome === "string") bump(totals.haiku, event.outcome);
  if (name === "haiku.capture" && typeof event.candidates === "number") totals.suggested += event.candidates;
}

function countEvents(lines: readonly string[]): EventTotals {
  const totals: EventTotals = { counts: {}, skipped: 0, delivered: 0, haiku: {}, suggested: 0 };
  for (const line of lines.filter((item: string): boolean => item.trim() !== "")) {
    const event: Record<string, unknown> | undefined = parseEvent(line);
    if (event === undefined) totals.skipped += 1;
    else tally(totals, event);
  }
  return totals;
}

function countLogWeeks(content: string, logByWeek: Counts): void {
  for (const line of content.split("\n")) {
    const day: string | undefined = LOG_LINE.exec(line)?.[1];
    if (day !== undefined) bump(logByWeek, isoWeek(day));
  }
}

function isPromoted(file: string, content: string): boolean {
  const origin: unknown = RESERVED.test(file) ? undefined : metadataOf(content).origin;
  return typeof origin === "string" && origin.startsWith("LOG.md");
}

function countMemories(input: ReportInput): { promoted: number; logByWeek: Counts; indexLines: number } {
  const logByWeek: Counts = {};
  let promoted: number = 0;
  let indexLines: number = 0;
  for (const { file, content } of input.memories) {
    if (file === "MEMORY.md") indexLines = markdownLines(content).length;
    if (file === "LOG.md") countLogWeeks(content, logByWeek);
    if (isPromoted(file, content)) promoted += 1;
  }
  return { promoted, logByWeek, indexLines };
}

export function buildReport(input: ReportInput): Report {
  const handoffs = { byStatus: {} as Counts, byDay: {} as Counts };
  countHandoffs(input, handoffs);
  const events: EventTotals = countEvents(input.events);
  const memories = countMemories(input);
  return {
    handoffsByStatus: handoffs.byStatus,
    handoffsByDay: handoffs.byDay,
    eventCounts: events.counts,
    eventsSkipped: events.skipped,
    summariesDelivered: events.delivered,
    haikuOutcomes: events.haiku,
    candidatesSuggested: events.suggested,
    candidatesPromoted: memories.promoted,
    logByWeek: memories.logByWeek,
    indexLines: memories.indexLines,
    stale: findStale(input.memories, input.now, input.staleDays),
    staleDays: input.staleDays,
  };
}

const list = (counts: Counts): string =>
  Object.entries(counts)
    .sort(([a]: [string, number], [b]: [string, number]): number => a.localeCompare(b))
    .map(([key, value]: [string, number]): string => `${key} ${value}`)
    .join(", ");

export function formatReport(report: Report): string[] {
  const total: number = Object.values(report.handoffsByStatus).reduce((sum: number, n: number): number => sum + n, 0);
  const lines: string[] = [
    `handoffs: ${total} (${list(report.handoffsByStatus) || "nenhum"})`,
    `handoffs por dia: ${list(report.handoffsByDay) || "nenhum"}`,
    `diário (LOG.md) por semana: ${list(report.logByWeek) || "nenhuma linha"}`,
    `índice: ${report.indexLines}/${INDEX_LINE_LIMIT} linhas`,
  ];
  if (Object.keys(report.eventCounts).length === 0) {
    lines.push("eventos: nenhum evento registrado (o mod só registra a partir da versão com `eventos/`)");
  } else {
    lines.push(
      `eventos: ${list(report.eventCounts)}`,
      `resumos entregues: ${report.summariesDelivered}`,
      `Haiku: ${list(report.haikuOutcomes) || "sem chamadas"}`,
    );
  }
  const promoted: string = `${report.candidatesPromoted} ${report.candidatesPromoted === 1 ? "promovido" : "promovidos"}`;
  lines.push(`candidatos: ${report.candidatesSuggested} sugeridos, ${promoted}`);
  if (report.eventsSkipped > 0)
    lines.push(`eventos ignorados (linha quebrada ou versão futura): ${report.eventsSkipped}`);
  lines.push(`memórias sem toque há mais de ${report.staleDays} dias: ${report.stale.length}`);
  for (const item of report.stale) lines.push(`  ${item.file}: desde ${item.lastTouched} (${item.ageDays} dias)`);
  return lines;
}
