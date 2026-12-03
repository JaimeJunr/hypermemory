import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { answer, summaryPath } from "../mod/hooks/inject-context.mjs";

const SESSION: string = "abcdef12-3456";
const CWD: string = "/repo/x";

function withHome(body: (home: string) => void): void {
  const home: string = mkdtempSync(join(tmpdir(), "hm-events-"));
  try {
    body(home);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

function events(home: string): Record<string, unknown>[] {
  const dir: string = join(home, ".claude/thinkback/eventos");
  return readdirSync(dir).flatMap((file: string): Record<string, unknown>[] =>
    readFileSync(join(dir, file), "utf8")
      .trim()
      .split("\n")
      .map((line: string) => JSON.parse(line)),
  );
}

const input = (name: string, extra: object = {}): string =>
  JSON.stringify({ hook_event_name: name, session_id: SESSION, cwd: CWD, ...extra });

test("SessionStart registra a origem (startup, resume, clear, compact), sem texto da conversa", (): void => {
  withHome((home: string): void => {
    answer(input("SessionStart", { source: "resume", prompt: "segredo hunter2" }), home);
    const [event] = events(home);
    expect(event).toMatchObject({
      v: 1,
      event: "hook.session_start",
      session: SESSION,
      project: "-repo-x",
      source: "resume",
    });
    expect(JSON.stringify(event)).not.toContain("hunter2");
  });
});

test("o prompt registra se entregou o resumo; a segunda vez no mesmo prompt não entrega", (): void => {
  withHome((home: string): void => {
    const path: string = summaryPath(home, CWD, SESSION);
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, "## Resumo\n\nonde parou");
    answer(input("UserPromptSubmit", { prompt: "oi" }), home);
    answer(input("UserPromptSubmit", { prompt: "oi de novo" }), home);
    const delivered = events(home).map((event) => event.delivered);
    expect(delivered).toEqual([true, false]);
  });
});

test("falha ao gravar o evento não trava a sessão nem muda a resposta", (): void => {
  withHome((home: string): void => {
    mkdirSync(join(home, ".claude/thinkback"), { recursive: true });
    writeFileSync(join(home, ".claude/thinkback/eventos"), "arquivo no lugar da pasta");
    const out: string = answer(input("SessionStart", { source: "startup" }), home);
    expect(JSON.parse(out).hookSpecificOutput.additionalContext).toContain("## Memória (Thinkback)");
  });
});

test("a retomada que não reentrega o resumo registra o motivo", (): void => {
  withHome((home: string): void => {
    const path: string = summaryPath(home, CWD, SESSION);
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, "## Resumo\n\nonde parou");
    answer(input("UserPromptSubmit"), home);
    answer(input("SessionStart", { source: "resume" }), home);
    writeFileSync(path, "## Resumo\n\nonde parou"); // o mod reescreve o resumo no session.start
    answer(input("UserPromptSubmit"), home);
    const prompts = events(home).filter((event) => event.event === "hook.prompt");
    expect(prompts.map((event) => [event.delivered, event.outcome])).toEqual([
      [true, "delivered"],
      [false, "resume_skipped"],
    ]);
  });
});
