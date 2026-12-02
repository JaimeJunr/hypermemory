import { expect, test } from "bun:test";
import { runCli } from "../src/cli";
import { formatMarker, readFormat, readScope, scopeMarker, scopeMarkerIssue } from "../src/format";
import { FakeMemoryReader, FakePreviousLogReader } from "./fixtures";

function checkFormat(files: Readonly<Record<string, string>>): ReturnType<typeof runCli> {
  return runCli(["fixture"], () => ({
    reader: new FakeMemoryReader(files),
    previousLog: new FakePreviousLogReader(),
  }));
}

test("check reports a missing first-line marker and gives an upgrade hint", (): void => {
  const fixtures: readonly Readonly<Record<string, string>>[] = [
    {},
    { "MEMORY.md": "# Index\n<!-- hypermemory-format: 1 -->\n" },
  ];
  for (const files of fixtures) {
    expect(checkFormat(files)).toEqual({
      exitCode: 1,
      output: ["MEMORY.md:1: format: received missing, expected thinkback-format 1; run hypermemory upgrade fixture"],
    });
  }
});

test("the upgrade hint quotes directory arguments with spaces or shell punctuation", (): void => {
  for (const [directory, expected] of [
    ["team memory", "'team memory'"],
    ["week's notes", "'week'\\''s notes'"],
    ["two\nlines", "'two'$'\\n''lines'"],
    ["-special", "./-special"],
  ] as const) {
    const result: ReturnType<typeof runCli> = runCli([directory], () => ({
      reader: new FakeMemoryReader({}),
      previousLog: new FakePreviousLogReader(),
    }));
    expect(result.output[0]).toEndWith(`run hypermemory upgrade ${expected}`);
  }
});

test("check reports an older explicit marker and gives an upgrade hint", (): void => {
  expect(checkFormat({ "MEMORY.md": "<!-- hypermemory-format: 0 -->\n" })).toEqual({
    exitCode: 1,
    output: ["MEMORY.md:1: format: received 0, expected thinkback-format 1; run hypermemory upgrade fixture"],
  });
});

test("check rejects newer markers with an update hint", (): void => {
  for (const version of [2, 309, "9007199254740993"]) {
    expect(checkFormat({ "MEMORY.md": `<!-- hypermemory-format: ${version} -->\n` })).toEqual({
      exitCode: 1,
      output: [`MEMORY.md:1: format: received ${version}, expected at most 1; update Hypermemory`],
    });
  }
});

test("check accepts the current version with LF or CRLF", (): void => {
  for (const ending of ["\n", "\r\n"]) {
    expect(checkFormat({ "MEMORY.md": `<!-- hypermemory-format: 1 -->${ending}` })).toEqual({
      exitCode: 0,
      output: ["ok: 0 memory files, MEMORY.md 1 lines, scope project"],
    });
  }
});

test("o marcador de formato e o de escopo escritos usam o nome Thinkback", (): void => {
  expect(formatMarker(1)).toBe("<!-- thinkback-format: 1 -->");
  expect(scopeMarker("shared")).toBe("<!-- thinkback-scope: shared -->");
});

test("o marcador novo e o antigo (hypermemory-) são lidos do mesmo jeito", (): void => {
  for (const prefix of ["thinkback", "hypermemory"]) {
    const index: string = `<!-- ${prefix}-format: 1 -->\n<!-- ${prefix}-scope: shared -->\n# Index\n`;
    expect(readFormat(index)).toBe(1n);
    expect(readScope(index)).toBe("shared");
  }
});

test("um valor de escopo inválido é reportado também com o marcador novo", (): void => {
  const issue = scopeMarkerIssue("<!-- thinkback-format: 1 -->\n<!-- thinkback-scope: public -->\n");
  expect(issue?.line).toBe(2);
});
