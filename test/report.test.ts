import { expect, test } from "bun:test";
import type { AgingInput } from "../src/aging";
import { buildReport, formatReport, isoWeek, type ReportInput } from "../src/report";

const NOW: Date = new Date("2026-12-03T12:00:00Z");
const handoff = (name: string, status: string): { file: string; content: string } => ({
  file: name,
  content: `---\nname: ${name.replace(".md", "")}\ndescription: "d"\nmetadata:\n  type: project\n  kind: session\n  status: ${status}\n  claimed_by:\n---\n\ncorpo\n`,
});
const memory = (file: string, extra: string, mtime: string = "2026-12-01"): AgingInput => ({
  file,
  content: `---\nname: ${file.replace(".md", "")}\ndescription: "d"\nmetadata:\n  type: project\n  kind: decision\n${extra}---\n\nfato\n`,
  mtime: new Date(`${mtime}T00:00:00Z`),
});
const event = (day: string, name: string, extra: object = {}): string =>
  JSON.stringify({ v: 1, ts: `${day}T10:00:00.000Z`, event: name, session: "s", project: "p", ...extra });

const INPUT: ReportInput = {
  now: NOW,
  staleDays: 180,
  handoffs: [
    handoff("handoff-2026-12-02-100000-aaaaaaaa.md", "claimed"),
    handoff("handoff-2026-12-02-110000-bbbbbbbb.md", "open"),
    handoff("handoff-2026-12-03-090000-cccccccc.md", "open"),
  ],
  memories: [
    { file: "MEMORY.md", content: "# i\n- a\n- b\n", mtime: NOW },
    {
      file: "LOG.md",
      content: "2026-11-30 | event | a\n2026-12-01 | event | b\n2026-12-03 | event | c\n",
      mtime: NOW,
    },
    memory("promovida.md", "  origin: LOG.md#L1-L2\n"),
    memory("manual.md", ""),
    memory("de-outro-lugar.md", "  origin: README.md#L1\n"),
    memory("velha.md", "", "2025-01-01"),
  ],
  events: [
    event("2026-12-03", "hook.session_start", { source: "startup" }),
    event("2026-12-03", "hook.prompt", { delivered: true }),
    event("2026-12-03", "hook.prompt", { delivered: false }),
    event("2026-12-03", "haiku.summary", { outcome: "ok" }),
    event("2026-12-03", "haiku.summary", { outcome: "rule" }),
    event("2026-12-03", "haiku.capture", { outcome: "failed", candidates: 0 }),
    event("2026-12-03", "haiku.capture", { outcome: "ok", candidates: 3 }),
    event("2026-12-03", "checkpoint.written", { outcome: "created" }),
    "{linha quebrada",
    JSON.stringify({ v: 99, event: "futuro" }),
  ],
};

test("handoffs contados por status e por dia", (): void => {
  const report = buildReport(INPUT);
  expect(report.handoffsByStatus).toEqual({ claimed: 1, open: 2 });
  expect(report.handoffsByDay).toEqual({ "2026-12-02": 2, "2026-12-03": 1 });
});

test("candidatos sugeridos vêm dos eventos e promovidos são as memórias com origin LOG.md", (): void => {
  const report = buildReport(INPUT);
  expect(report.candidatesSuggested).toBe(3);
  expect(report.candidatesPromoted).toBe(1);
});

test("resumos entregues, Haiku por resultado e eventos por tipo; linha quebrada e versão futura são contadas à parte", (): void => {
  const report = buildReport(INPUT);
  expect(report.summariesDelivered).toBe(1);
  expect(report.haikuOutcomes).toEqual({ ok: 2, rule: 1, failed: 1 });
  expect(report.eventCounts["hook.prompt"]).toBe(2);
  expect(report.eventsSkipped).toBe(2);
});

test("diário por semana ISO, linhas de LOG.md só", (): void => {
  const report = buildReport(INPUT);
  expect(report.logByWeek).toEqual({ "2026-W49": 3 });
  expect(isoWeek("2026-12-03")).toBe("2026-W49");
  expect(isoWeek("2026-01-01")).toBe("2026-W01");
  expect(isoWeek("2027-01-01")).toBe("2026-W53");
});

test("uso do índice e memórias velhas (mesma regra do aging), sem contar MEMORY.md, LOG.md e handoffs", (): void => {
  const report = buildReport(INPUT);
  expect(report.indexLines).toBe(3);
  expect(report.stale.map((item) => item.file)).toEqual(["velha.md"]);
});

test("a saída em texto diz cada número e, sem eventos, avisa que o mod ainda não registrou", (): void => {
  const text: string = formatReport(buildReport(INPUT)).join("\n");
  expect(text).toContain("handoffs: 3 (claimed 1, open 2)");
  expect(text).toContain("índice: 3/150 linhas");
  expect(text).toContain("resumos entregues: 1");
  expect(text).toContain("candidatos: 3 sugeridos, 1 promovido");
  expect(text).toContain("velha.md");
  const empty: string = formatReport(buildReport({ ...INPUT, events: [] })).join("\n");
  expect(empty).toContain("nenhum evento registrado");
});

test("a lista sai em ordem alfabética: dias e semanas ficam em ordem cronológica", (): void => {
  const text: string = formatReport(buildReport(INPUT)).join("\n");
  expect(text).toContain("handoffs por dia: 2026-12-02 2, 2026-12-03 1");
});
