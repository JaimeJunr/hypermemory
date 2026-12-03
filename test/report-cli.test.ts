import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadReportInput, runStatus } from "../src/report-cli";

const NOW: Date = new Date("2026-12-03T12:00:00Z");
const HANDOFF: string = `---\nname: h\ndescription: "d"\nmetadata:\n  type: project\n  kind: session\n  status: open\n---\n\ncorpo\n`;

function withDisk(body: (memory: string, home: string) => void): void {
  const root: string = mkdtempSync(join(tmpdir(), "hm-status-"));
  try {
    const memory: string = join(root, "memory");
    mkdirSync(memory);
    writeFileSync(join(memory, "MEMORY.md"), "# i\n");
    mkdirSync(join(root, "home/sessoes/-repo-a"), { recursive: true });
    mkdirSync(join(root, "home/sessoes/-repo-b"), { recursive: true });
    writeFileSync(join(root, "home/sessoes/-repo-a/handoff-2026-12-02-100000-aaaaaaaa.md"), HANDOFF);
    writeFileSync(join(root, "home/sessoes/-repo-b/handoff-2026-12-02-110000-bbbbbbbb.md"), HANDOFF);
    writeFileSync(join(root, "home/sessoes/-repo-a/.resumo-x.md"), "resumo");
    mkdirSync(join(root, "home/eventos"));
    const line = (project: string): string =>
      `${JSON.stringify({ v: 1, ts: "2026-12-03T10:00:00.000Z", event: "hook.prompt", session: "s", project, delivered: true })}\n`;
    writeFileSync(join(root, "home/eventos/hook-a.jsonl"), line("-repo-a"));
    writeFileSync(join(root, "home/eventos/hook-b.jsonl"), line("-repo-b") + line("-repo-b"));
    body(memory, join(root, "home"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("sem --projeto lê os handoffs e eventos de todos os projetos; .resumo não é handoff", (): void => {
  withDisk((memory: string, home: string): void => {
    const input = loadReportInput([memory, "--thinkback", home], NOW);
    expect(input?.handoffs).toHaveLength(2);
    expect(input?.events).toHaveLength(3);
  });
});

test("--projeto limita ao projeto daquela pasta (mesmo slug do mod)", (): void => {
  withDisk((memory: string, home: string): void => {
    const input = loadReportInput([memory, "--thinkback", home, "--projeto", "/repo/b"], NOW);
    expect(input?.handoffs.map((item) => item.file)).toEqual(["handoff-2026-12-02-110000-bbbbbbbb.md"]);
    expect(input?.events).toHaveLength(2);
  });
});

test("o relatório sai com 0 e só lê: a pasta de memória fica como estava", (): void => {
  withDisk((memory: string, home: string): void => {
    const before: string[] = readdirSync(memory);
    const result = runStatus([memory, "--thinkback", home], NOW);
    expect(result.exitCode).toBe(0);
    expect(result.output.join("\n")).toContain("handoffs: 2 (open 2)");
    expect(readdirSync(memory)).toEqual(before);
  });
});

test("uso errado e pasta inexistente saem com 1", (): void => {
  expect(runStatus([], NOW).exitCode).toBe(1);
  expect(runStatus(["x", "--days", "abc"], NOW).exitCode).toBe(1);
  const missing = runStatus(["/nao/existe/mesmo"], NOW);
  expect(missing.exitCode).toBe(1);
  expect(missing.output[0]).toContain("/nao/existe/mesmo");
});

test("pasta pessoal sem sessoes/ nem eventos/ ainda dá relatório, sem erro", (): void => {
  withDisk((memory: string): void => {
    const result = runStatus([memory, "--thinkback", "/nao/existe"], NOW);
    expect(result.exitCode).toBe(0);
    expect(result.output.join("\n")).toContain("nenhum evento registrado");
  });
});
