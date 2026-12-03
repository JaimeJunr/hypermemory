import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";

function json(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
}

function run(wrapper: string, args: readonly string[]): Bun.SyncSubprocess<"pipe", "pipe"> {
  return Bun.spawnSync([wrapper, ...args], { stdout: "pipe", stderr: "pipe" });
}

test("o atalho bin/hypermemory do nome antigo não existe mais", (): void => {
  expect(existsSync("bin/hypermemory")).toBe(false);
});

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

test("os usos de aging e init citam thinkback", (): void => {
  const output = (args: readonly string[]): string => {
    const result = run("bin/thinkback", args);
    return `${result.stdout.toString()}${result.stderr.toString()}`;
  };
  expect(output(["aging"])).toContain("usage: thinkback aging");
  expect(output(["init"])).toContain("thinkback init <dir>");
});
