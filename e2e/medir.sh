#!/usr/bin/env bash
# Medição de ponta a ponta do mod com `claude -p` real (Haiku), num HOME temporário: não toca ~/.claude/thinkback.
# Gasta cota do Claude e fica fora do CI. O HOME temporário recebe só um link para ~/.claude/.credentials.json
# (login, nunca lido pelo script); o claude pode renovar o token por esse link.
#
# Cenários: a) sessão A grava o handoff; b) sessão B recebe o resumo no primeiro prompt, uma vez só;
# c) o registro mostra a chamada ao Haiku (o fallback por regra com o Haiku forçado a falhar não dá para
# provocar aqui: a chamada do mod usa o mesmo login do modelo principal; fica no teste do mod, session.test.ts);
# d) candidatos a memória no resumo; e) o diário LOG.md aceita a linha; f) retomada (--resume) e o session.start.
# Uso: e2e/medir.sh   (saída: uma linha PASSOU/FALHOU por verificação e o registro de eventos de cada sessão)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$(mktemp -d /tmp/thinkback-medir.XXXXXX)"
REAL_HOME="$HOME"
export HOME="$WORK/home"
PROJ="$WORK/proj"
mkdir -p "$HOME/.claude" "$PROJ"
ln -s "$REAL_HOME/.claude/.credentials.json" "$HOME/.claude/.credentials.json"
SLUG="$(printf '%s' "$PROJ" | sed 's/[^A-Za-z0-9]/-/g')"
SESSOES="$HOME/.claude/thinkback/sessoes/$SLUG"
EVENTOS="$HOME/.claude/thinkback/eventos"
FAILED=0

claude_p() { # claude_p <log> <argumentos...>
  local log="$1"; shift
  (cd "$PROJ" && claude -p "$@" --model haiku --plugin-dir "$ROOT/mod" --debug-file "$WORK/$log.log" >"$WORK/$log.out" 2>&1) || true
}
check() { if "${@:2}"; then echo "PASSOU: $1"; else echo "FALHOU: $1"; FAILED=1; fi; }
events() { cat "$EVENTOS"/*.jsonl 2>/dev/null || true; }
count() { events | grep -c "$1" || true; }

A=$(uuidgen); B=$(uuidgen)
claude_p a --session-id "$A" "Decisão: o cache do projeto usa SQLite. Estou consertando o login em login.ts. Responda só: ok."
check "a) handoff gravado pela sessão A" test -n "$(ls "$SESSOES"/handoff-*.md 2>/dev/null)"
check "a) evento checkpoint.written" test "$(count checkpoint.written)" -ge 1

claude_p b --session-id "$B" "Qual era o assunto da sessão anterior? Responda em uma frase."
check "b) resumo marcado como entregue" grep -q "thinkback: entregue" "$SESSOES/.resumo-$B.md"
check "b) entregue uma vez no primeiro prompt" test "$(count '"delivered":true')" -eq 1
check "c) chamada ao Haiku registrada (ok ou regra)" test "$(count '"event":"haiku.summary"')" -ge 1
check "d) candidatos no resumo" grep -q "Candidatos a memória" "$SESSOES/.resumo-$B.md"

claude_p b2 --resume "$B" "Mais uma pergunta: responda ok."
check "f) retomada não reentrega o resumo" test "$(count '"delivered":true')" -eq 1
echo "f) retomada: hook.session_start por origem e session.start do mod na sessão B:"
events | grep -h "\"session\":\"$B\"" | grep -E 'session_start|"event":"session.start"|hook.prompt' | cut -c1-160

mkdir -p "$WORK/mem" && cp -r "$ROOT/memory/." "$WORK/mem/"
printf '2026-12-03 | event | medição de ponta a ponta feita\n' >> "$WORK/mem/LOG.md"
check "e) LOG.md aceita a linha" bun run "$ROOT/src/cli.ts" "$WORK/mem"
echo "--- thinkback status ---"; "$ROOT/bin/thinkback" status "$WORK/mem" --thinkback "$HOME/.claude/thinkback"
echo "arquivos em $WORK (apague com gio trash quando terminar)"
exit "$FAILED"
