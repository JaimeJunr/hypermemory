import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { projectSlug } from "../mod/hooks/handoff-rules";
import { loadDirectory } from "./aging-cli";
import { buildReport, formatReport, type ReportInput } from "./report";

const USAGE: string = "usage: thinkback status <memory-dir> [--thinkback <pasta-pessoal>] [--projeto <cwd>] [--days N]";
const DEFAULT_DAYS: number = 180;

interface StatusResult {
  readonly exitCode: 0 | 1;
  readonly output: readonly string[];
}

function option(args: readonly string[], name: string): string | undefined {
  const at: number = args.indexOf(name);
  return at < 0 ? undefined : args[at + 1];
}

function names(directory: string, keep: (name: string) => boolean): string[] {
  return existsSync(directory) ? readdirSync(directory).filter(keep).sort() : [];
}

function handoffsOf(sessions: string, slug: string | undefined): ReportInput["handoffs"] {
  const projects: string[] = slug === undefined ? names(sessions, () => true) : [slug];
  return projects.flatMap((project: string) =>
    names(join(sessions, project), (name: string) => /^handoff-.*\.md$/.test(name)).map((file: string) => ({
      file,
      content: readFileSync(join(sessions, project, file), "utf8"),
    })),
  );
}

function eventsOf(directory: string, slug: string | undefined): string[] {
  const lines: string[] = names(directory, (name: string) => name.endsWith(".jsonl")).flatMap((file: string) =>
    readFileSync(join(directory, file), "utf8").split("\n"),
  );
  return lines.filter(
    (line: string): boolean =>
      line.trim() !== "" && (slug === undefined || line.includes(`"project":${JSON.stringify(slug)}`)),
  );
}

// undefined: argumentos inválidos (a mensagem de uso sai em runStatus). Lê só; nunca grava.
export function loadReportInput(args: readonly string[], now: Date): ReportInput | undefined {
  const directory: string | undefined = args[0];
  const days: number = Number(option(args, "--days") ?? DEFAULT_DAYS);
  if (directory === undefined || directory.startsWith("--") || !Number.isInteger(days) || days <= 0) return undefined;
  const home: string = option(args, "--thinkback") ?? join(homedir(), ".claude/thinkback");
  const project: string | undefined = option(args, "--projeto");
  const slug: string | undefined = project === undefined ? undefined : projectSlug(project);
  return {
    now,
    staleDays: days,
    memories: loadDirectory(directory),
    handoffs: handoffsOf(join(home, "sessoes"), slug),
    events: eventsOf(join(home, "eventos"), slug),
  };
}

export function runStatus(args: readonly string[], now: Date): StatusResult {
  try {
    const input: ReportInput | undefined = loadReportInput(args, now);
    if (input === undefined) return { exitCode: 1, output: [USAGE] };
    return { exitCode: 0, output: formatReport(buildReport(input)) };
  } catch (error: unknown) {
    const reason: string = error instanceof Error ? error.message : String(error);
    return { exitCode: 1, output: [`${args[0]}: could not read directory: ${JSON.stringify(reason)}`] };
  }
}

if (import.meta.main) {
  const result: StatusResult = runStatus(Bun.argv.slice(2), new Date());
  for (const line of result.output) console.log(line);
  process.exitCode = result.exitCode;
}
