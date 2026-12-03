import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DELIVERED_MARK, projectSlug } from "../mod/hooks/handoff-rules";
import { answer, contextFor, DELIVERED, summaryPath } from "../mod/hooks/inject-context.mjs";

// O hook de comando é o único canal que o cc-plugin-sec-default deixa chegar ao modelo (medido em 2026-11-20):
// ele entrega as regras na abertura e o resumo preparado pelo mod no primeiro prompt.
const SESSION: string = "abcdef12-3456";
const CWD: string = "/repo/x";

interface Disk {
  readonly home: string;
  readonly done: () => void;
}

function disk(): Disk {
  const home: string = mkdtempSync(join(tmpdir(), "hm-inject-"));
  return { home, done: (): void => rmSync(home, { recursive: true, force: true }) };
}

function prompt(home: string): string | undefined {
  return contextFor({ hook_event_name: "UserPromptSubmit", session_id: SESSION, cwd: CWD }, home);
}

function seed(home: string, text: string): string {
  const path: string = summaryPath(home, CWD, SESSION);
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, text);
  return path;
}

test("a abertura da sessão recebe as regras do Thinkback, de qualquer origem", (): void => {
  for (const source of ["startup", "resume", "clear", "compact"]) {
    const text: string | undefined = contextFor(
      { hook_event_name: "SessionStart", source, session_id: SESSION, cwd: CWD },
      "/h",
    );
    expect(text).toContain("## Memória (Thinkback)");
  }
});

test("o primeiro prompt recebe o resumo preparado pelo mod, e só ele", (): void => {
  const { home, done } = disk();
  try {
    const path: string = seed(home, "## Resumo da sessão anterior\n\nOnde parou: notas.txt");
    expect(path).toBe(`${home}/.claude/thinkback/sessoes/-repo-x/.resumo-${SESSION}.md`);
    expect(prompt(home)).toContain("notas.txt");
    expect(prompt(home)).toBeUndefined();
    expect(readFileSync(path, "utf8")).toContain("notas.txt");
  } finally {
    done();
  }
});

test("sem resumo preparado o prompt segue sem contexto extra", (): void => {
  const { home, done } = disk();
  try {
    expect(prompt(home)).toBeUndefined();
  } finally {
    done();
  }
});

test("evento que o hook não trata não ganha contexto", (): void => {
  expect(contextFor({ hook_event_name: "Stop", session_id: SESSION, cwd: CWD }, "/h")).toBeUndefined();
});

function run(input: string, home: string): string {
  const result = Bun.spawnSync(["node", "mod/hooks/inject-context.mjs"], {
    stdin: Buffer.from(input),
    env: { ...process.env, HOME: home },
  });
  expect(result.exitCode).toBe(0);
  return result.stdout.toString();
}

test("rodado pelo Claude Code, imprime o JSON do hook com o contexto", (): void => {
  const out: string = run(
    JSON.stringify({ hook_event_name: "SessionStart", source: "startup", session_id: SESSION, cwd: CWD }),
    "/h",
  );
  const parsed = JSON.parse(out);
  expect(parsed.hookSpecificOutput.hookEventName).toBe("SessionStart");
  expect(parsed.hookSpecificOutput.additionalContext).toContain("## Memória (Thinkback)");
});

test("entrada quebrada não trava a sessão: sai 0 e não imprime nada", (): void => {
  expect(run("{não é json", "/h")).toBe("");
});

test("a resposta em processo traz o JSON do hook e fica vazia sem contexto ou com entrada quebrada", (): void => {
  const out: string = answer(JSON.stringify({ hook_event_name: "SessionStart", session_id: SESSION, cwd: CWD }), "/h");
  expect(JSON.parse(out).hookSpecificOutput.hookEventName).toBe("SessionStart");
  expect(answer(JSON.stringify({ hook_event_name: "Stop", session_id: SESSION, cwd: CWD }), "/h")).toBe("");
  expect(answer("{quebrado", "/h")).toBe("");
});

test("pasta de projeto com caminho longo fica dentro do limite de 255 bytes e igual nos dois lados", (): void => {
  const long: string = `/repo/${"a".repeat(150)}/${"b".repeat(140)}`;
  const slug: string = projectSlug(long);
  expect(Buffer.byteLength(slug)).toBeLessThanOrEqual(255);
  expect(projectSlug(`${long}x`)).not.toBe(slug);
  expect(summaryPath("/h", long, SESSION)).toBe(`/h/.claude/thinkback/sessoes/${slug}/.resumo-${SESSION}.md`);
  expect(projectSlug("/mnt/xs1000/me/my.repo")).toBe("-mnt-xs1000-me-my-repo");
});

test("a marca de entregue é a mesma no hook e no mod, com o nome Thinkback", (): void => {
  expect(DELIVERED).toBe(DELIVERED_MARK);
  expect(DELIVERED).toBe("<!-- thinkback: entregue -->");
});

test("resumo com a marca antiga (hypermemory) não é entregue de novo", (): void => {
  const { home, done } = disk();
  try {
    const path: string = seed(home, "## Resumo da sessão anterior\n\nOnde parou: notas.txt");
    writeFileSync(path, `<!-- hypermemory: entregue -->\n${readFileSync(path, "utf8")}`);
    expect(prompt(home)).toBeUndefined();
  } finally {
    done();
  }
});

// O mod reescreve o resumo (sem a marca) a cada session.start, depois do hook de comando: o teste faz o mesmo.
function reopen(home: string, source: string, rewrite: boolean = true): void {
  contextFor({ hook_event_name: "SessionStart", source, session_id: SESSION, cwd: CWD }, home);
  if (rewrite) writeFileSync(summaryPath(home, CWD, SESSION), "## Resumo da sessão anterior\n\nOnde parou: notas.txt");
}

test("retomada (resume) de sessão que já recebeu o resumo não o entrega de novo: o transcript já o tem", (): void => {
  const { home, done } = disk();
  try {
    const path: string = seed(home, "## Resumo da sessão anterior\n\nOnde parou: notas.txt");
    expect(prompt(home)).toContain("notas.txt");
    reopen(home, "resume");
    expect(prompt(home)).toBeUndefined();
    expect(readFileSync(path, "utf8").startsWith(DELIVERED)).toBe(true);
    expect(prompt(home)).toBeUndefined();
  } finally {
    done();
  }
});

test("a retomada seguinte também é pulada, e clear e compact entregam de novo", (): void => {
  const { home, done } = disk();
  try {
    seed(home, "## Resumo da sessão anterior\n\nOnde parou: notas.txt");
    expect(prompt(home)).toContain("notas.txt");
    reopen(home, "resume");
    expect(prompt(home)).toBeUndefined();
    reopen(home, "resume");
    expect(prompt(home)).toBeUndefined();
    for (const source of ["clear", "compact", "startup"]) {
      reopen(home, source);
      expect(prompt(home)).toContain("notas.txt");
    }
  } finally {
    done();
  }
});

test("retomada de sessão que nunca recebeu o resumo (fechou antes do primeiro prompt) entrega", (): void => {
  const { home, done } = disk();
  try {
    seed(home, "## Resumo da sessão anterior\n\nOnde parou: notas.txt");
    reopen(home, "resume");
    expect(prompt(home)).toContain("notas.txt");
  } finally {
    done();
  }
});

test("resume sem resumo nenhum não deixa rastro nem trava", (): void => {
  const { home, done } = disk();
  try {
    reopen(home, "resume", false);
    expect(prompt(home)).toBeUndefined();
  } finally {
    done();
  }
});

test("duas retomadas seguidas sem prompt no meio ainda pulam o resumo já entregue", (): void => {
  const { home, done } = disk();
  try {
    seed(home, "## Resumo da sessão anterior\n\nOnde parou: notas.txt");
    expect(prompt(home)).toContain("notas.txt");
    reopen(home, "resume");
    reopen(home, "resume");
    expect(prompt(home)).toBeUndefined();
  } finally {
    done();
  }
});

test("retomada cujo resumo reescrito traz handoff novo entrega o resumo novo", (): void => {
  const { home, done } = disk();
  try {
    const path: string = seed(home, "## Resumo da sessão anterior\n\nOnde parou: notas.txt");
    expect(prompt(home)).toContain("notas.txt");
    contextFor({ hook_event_name: "SessionStart", source: "resume", session_id: SESSION, cwd: CWD }, home);
    writeFileSync(path, "## Resumo da sessão anterior\n\nOnde parou: notas.txt\n\n### handoff-novo\n\nfalta o deploy");
    expect(prompt(home)).toContain("falta o deploy");
    expect(readFileSync(path, "utf8").startsWith(DELIVERED)).toBe(true);
    expect(prompt(home)).toBeUndefined();
  } finally {
    done();
  }
});

test("o resumo novo da retomada ainda entra depois de duas retomadas sem prompt", (): void => {
  const { home, done } = disk();
  try {
    const path: string = seed(home, "## Resumo da sessão anterior\n\nOnde parou: notas.txt");
    expect(prompt(home)).toContain("notas.txt");
    reopen(home, "resume");
    contextFor({ hook_event_name: "SessionStart", source: "resume", session_id: SESSION, cwd: CWD }, home);
    writeFileSync(path, "## Resumo da sessão anterior\n\nOnde parou: outra coisa");
    expect(prompt(home)).toContain("outra coisa");
  } finally {
    done();
  }
});
