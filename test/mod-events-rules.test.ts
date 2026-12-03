import { expect, test } from "bun:test";
import { EVENT_VERSION, eventsPath, formatEvent } from "../mod/hooks/events-rules";
import { eventLine, eventsPath as hookEventsPath } from "../mod/hooks/inject-context.mjs";

const AT: number = Date.UTC(2026, 11, 3, 16, 0, 0);

test("a linha do evento leva versão, hora, evento, sessão e projeto, e nada além do que foi dado", (): void => {
  const line: string = formatEvent(AT, "handoffs.picked", "abc-123", "-repo", { count: 2, carried: 0 });
  expect(JSON.parse(line)).toEqual({
    v: EVENT_VERSION,
    ts: "2026-12-03T16:00:00.000Z",
    event: "handoffs.picked",
    session: "abc-123",
    project: "-repo",
    count: 2,
    carried: 0,
  });
  expect(line.includes("\n")).toBe(false);
});

test("campo fora da lista e texto livre são descartados: o registro não guarda conversa nem segredo", (): void => {
  const line: string = formatEvent(AT, "haiku.summary", "s", "p", {
    outcome: "ok",
    source: "o usuário pediu a senha hunter2",
    prompt: "texto da conversa",
    count: Number.NaN,
  });
  const parsed: Record<string, unknown> = JSON.parse(line);
  expect(parsed.outcome).toBe("ok");
  expect(parsed).not.toHaveProperty("source");
  expect(parsed).not.toHaveProperty("prompt");
  expect(parsed).not.toHaveProperty("count");
  expect(line).not.toContain("hunter2");
});

test("o arquivo fica em eventos/ na pasta pessoal, um por escritor e sessão", (): void => {
  expect(eventsPath("/h", "mod", "abc-123")).toBe("/h/.claude/thinkback/eventos/mod-abc-123.jsonl");
  expect(eventsPath("/h", "hook", "../x/y")).toBe("/h/.claude/thinkback/eventos/hook----x-y.jsonl");
});

test("o hook de comando (JS puro) e o mod geram a mesma linha e o mesmo caminho", (): void => {
  const fields = { source: "resume", count: 3, outcome: "ok", fresh: "lixo com espaço" };
  expect(eventLine(AT, "summary.prepared", "s1", "-repo", fields)).toBe(
    formatEvent(AT, "summary.prepared", "s1", "-repo", fields),
  );
  expect(hookEventsPath("/h", "s/1")).toBe(eventsPath("/h", "hook", "s/1"));
});

test("palavra com 40 caracteres passa e com 41 cai: o registro não guarda frase", (): void => {
  const at40: string = "a".repeat(40);
  expect(JSON.parse(formatEvent(AT, "hook.prompt", "s", "p", { outcome: at40 })).outcome).toBe(at40);
  expect(JSON.parse(formatEvent(AT, "hook.prompt", "s", "p", { outcome: `${at40}a` }))).not.toHaveProperty("outcome");
});
