# Medição do Thinkback (2026-12-03)

Pergunta: o que o Thinkback copiou dos concorrentes (handoff entre sessões, resumo reescrito pelo Haiku, candidatos a memória, diário `LOG.md`, índice com orçamento, envelhecimento) funciona dentro do Claude Code? Antes deste PR o mod não registrava nada; agora ele grava eventos e o `thinkback status` os lê.

## O que está provado

Com o modelo e o disco falsos (`claude plugin test mod`, 21 testes; `bun run gate`, 257 testes):

| Cenário | Prova |
| --- | --- |
| a) a sessão A grava o handoff a cada turno | `session.test.ts`: "o fim de cada turno ... reescreve o handoff" e o evento `checkpoint.written` com `created` e depois `updated` |
| b) a sessão B recebe o resumo no primeiro prompt, uma vez só | `test/inject-events.test.ts`: `hook.prompt` com `delivered` `[true, false]` para dois prompts seguidos |
| c) chamada ao Haiku e fallback por regra | `test/mod-session-flow.test.ts`: `haiku.summary` com `ok`, `rule` (sem resposta) e `failed` (a chamada lança erro); o resumo sai com o texto por regra |
| d) candidatos entram no resumo | `session.test.ts` (resumo traz "Candidatos a memória") e `haiku.capture` com `candidates` |
| e) o diário aceita a linha | `bun run src/cli.ts` (validador) sobre `LOG.md` com a linha nova, em `e2e/medir.sh` |

O registro não guarda texto: só campos de uma lista, e só número, booleano ou palavra de até 40 caracteres `[a-z0-9_.:-]` (testes e dois mutantes em `scripts/mutants.ts`).

`thinkback status memory --projeto <este repo>` sobre os dados reais (só leitura, medido em 2026-12-03): 3 handoffs (2 claimed, 1 open), índice 2/150 linhas, "nenhum evento registrado" (o mod instalado ainda é o anterior a este PR). Sem `--projeto`: 417 handoffs em todos os projetos, 335 claimed e 82 open.

## Medição ao vivo (`e2e/medir.sh`, `claude -p` com Haiku real, HOME temporário, medido em 2026-12-03 14:04)

Saída: `PASSOU` em a (handoff gravado e `checkpoint.written`), b (resumo marcado como entregue, `delivered:true` uma vez no primeiro prompt), c (chamada ao Haiku registrada; o log de debug traz `$.model.complete (thinkback-escopo): claude-haiku-5-5 answered in 1796ms` e `in 2731ms`), d (resumo com "Candidatos a memória") e e (`LOG.md` aceita a linha). `thinkback status` sobre essa pasta: `eventos: checkpoint.written 3, haiku.capture 1, haiku.summary 1, handoffs.picked 3, hook.prompt 3, hook.session_start 3, session.start 3, summary.prepared 2`, `resumos entregues: 2`, `Haiku: ok 2`, `candidatos: 1 sugeridos`.

Linha do tempo da sessão B (`startup` e depois `--resume`):

```
17:04:31.784 hook.session_start source=startup
17:04:32.002 session.start (mod)
17:04:32.018 handoffs.picked count=1 carried=0
17:04:33.827 haiku.capture ok candidates=1
17:04:34.757 haiku.summary ok
17:04:34.940 hook.prompt delivered=true
17:04:38.971 hook.session_start source=resume
17:04:39.035 session.start (mod)
17:04:39.050 handoffs.picked count=0 carried=1
17:04:40.529 hook.prompt delivered=true     <- o mesmo resumo, de novo
```

## O que não deu para medir

- **O fallback com o Haiku forçado a falhar, ao vivo**: a chamada do mod usa o mesmo login do modelo principal, então derrubá-la derruba a sessão inteira. Fica coberto pelos testes do mod (`rule` e `failed`).
- **Fallback com o Haiku forçado a falhar, ao vivo.** Não dá para automatizar: a chamada do mod usa o mesmo login do modelo principal, então derrubá-la derruba a sessão inteira. Fica coberto pelos testes acima.
- **Hot reload.** O hook `session.start` do mod roda de novo quando o Claude Code recarrega o mod (a skill `plugin-authoring` diz isso). Isso não foi provocado de propósito.

## Anomalia: o resumo de 24/11 chegou 3 vezes em 03/12

Conclusão: **comportamento esperado pelo código, não bug de disparo.** O `session.start` não dispara por prompt; dispara na abertura e na retomada (e na recarga do mod). Cada disparo reescreve `.resumo-<sessão>.md` sem a marca de entregue e o prompt seguinte entrega de novo. **Reproduzido ao vivo** na linha do tempo acima: o `--resume` da sessão B gerou `hook.session_start source=resume`, `session.start` do mod, `handoffs.picked carried=1` (sem nova chamada ao Haiku) e uma segunda entrega do mesmo resumo; os prompts dentro da mesma execução não repetem.

Evidência nos dados reais (medida em 2026-12-03, só leitura em `~/.claude/thinkback/sessoes/-mnt-xs1000-me-hypermemory`):

1. Os resumos das duas sessões abertas ali (`d108e8e2` e `4d6d51b0`) foram reescritos às 13:53:03,42 e 13:53:03,78: dois arquivos de sessões diferentes no mesmo segundo, quando o app foi fechado e reaberto. Uma recarga do mod provocada por uma sessão só tocaria o arquivo dela.
2. Os prompts das 13:51 e depois do reinício não repetiram o bloco "Resumo da sessão anterior" no contexto adicionado pelo hook; só o primeiro prompt depois de cada abertura ou retomada o trouxe.
3. O handoff de 24/11 tem `claimed_by: 2026-12-03 d108e8e2-...`: foi pego uma vez por essa sessão; as outras entregas foram do `carried` (já pego pela própria sessão, mesmo texto, sem nova chamada ao Haiku).

Os três horários (13:32, 13:35, 13:45) **não** podem ser verificados: não havia registro de eventos. O que dá para dizer é o mecanismo. A partir deste PR a pergunta se responde com `eventos/`: `hook.session_start` com `source` (`startup`, `resume`, `clear`, `compact`) mostra a abertura; um `session.start` do mod sem `hook.session_start` perto é recarga do mod; `hook.prompt` com `delivered: true` conta as entregas.

Ponto de atenção (não corrigido aqui, por não ser o pedido): na origem `resume` o transcript já contém o resumo entregue antes, então reentregar duplica o texto no contexto. Na `clear` e na `compact` o resumo se perdeu e a reentrega faz sentido. Decidir isso com dados dos eventos é o próximo passo.
