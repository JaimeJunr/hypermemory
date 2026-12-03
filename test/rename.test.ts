import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, statSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

function json(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
}

function run(wrapper: string, args: readonly string[]): Bun.SyncSubprocess<"pipe", "pipe"> {
  return Bun.spawnSync([wrapper, ...args], { stdout: "pipe", stderr: "pipe" });
}

test("o pacote, o plugin e o marketplace usam o nome Thinkback", (): void => {
  expect(json("package.json").name).toBe("thinkback");
  expect(json("mod/.claude-plugin/plugin.json").name).toBe("thinkback-escopo");
  const marketplace = json(".claude-plugin/marketplace.json") as { name: string; plugins: { name: string }[] };
  expect(marketplace.name).toBe("thinkback");
  expect(marketplace.plugins.map((plugin): string => plugin.name)).toEqual(["thinkback-escopo"]);
});

test("o CLI thinkback se apresenta pelo nome novo", (): void => {
  const result = run("bin/thinkback", ["desconhecido"]);
  expect(result.exitCode).toBe(1);
  expect(result.stderr.toString()).toStartWith("usage: thinkback <check");
});

test("bin/hypermemory continua funcionando e entrega ao thinkback", (): void => {
  expect(statSync("bin/hypermemory").mode & 0o111).not.toBe(0);
  const result = run("bin/hypermemory", ["desconhecido"]);
  expect(result.exitCode).toBe(1);
  expect(result.stderr.toString()).toStartWith("usage: thinkback <check");
});

test("os usos de aging e init citam thinkback", (): void => {
  const output = (args: readonly string[]): string => {
    const result = run("bin/thinkback", args);
    return `${result.stdout.toString()}${result.stderr.toString()}`;
  };
  expect(output(["aging"])).toContain("usage: thinkback aging");
  expect(output(["init"])).toContain("thinkback init <dir>");
});

test("o link ~/.local/bin/hypermemory (symlink para o atalho) chega ao thinkback de outra pasta", (): void => {
  const directory: string = mkdtempSync(join(tmpdir(), "thinkback-link-"));
  try {
    const link: string = join(directory, "hypermemory");
    symlinkSync(resolve("bin/hypermemory"), link);
    const result = run(link, ["desconhecido"]);
    expect(result.exitCode).toBe(1);
    expect(result.stderr.toString()).toStartWith("usage: thinkback <check");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
