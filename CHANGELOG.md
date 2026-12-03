# Changelog

Todas as mudanças notáveis deste projeto serão documentadas neste arquivo.

O formato segue o [Keep a Changelog 1.1.0](https://keepachangelog.com/pt-BR/1.1.0/)
e o projeto adota o [Versionamento Semântico 2.0.0](https://semver.org/lang/pt-BR/spec/v2.0.0.html).

## [Unreleased]

### Removed

- O atalho `bin/hypermemory` (nome antigo do CLI) e o teste dele saem. **Quebra:** quem ainda tem um link `~/.local/bin/hypermemory` apontando para ele precisa trocá-lo por um link para `bin/thinkback`.

## [0.5.0] - 2026-12-03

### Changed

- A retomada (`--resume`) não reentrega mais o resumo da sessão anterior quando a sessão já o recebeu: o transcript antigo volta com o resumo dentro e a segunda entrega só o duplicava (medido em 2026-12-03 com `claude -p`: `hook.session_start source=resume` seguido de `hook.prompt delivered=true`). `startup`, `clear` e `compact` seguem entregando, e a retomada de sessão que fechou antes de receber o resumo também. O hook de comando decide no `SessionStart`, que roda antes do `session.start` do mod, e guarda o texto já entregue em `.retomada-<sessão>` até o primeiro prompt, que só pula o resumo se o reescrito for igual a ele (handoff novo pego na retomada entra); retomadas seguidas sem prompt mantêm o marcador; o evento `hook.prompt` ganha `outcome` (`delivered`, `already`, `resume_skipped`, `none`).

### Added

- Registro de eventos dos hooks, para medir se o mod funciona: uma linha JSON por evento em `~/.claude/thinkback/eventos/` (`mod-<sessão>.jsonl`, gravado pelo mod, e `hook-<sessão>.jsonl`, gravado pelo hook de comando). Eventos: `session.start` e `hook.session_start` (com a origem startup, resume, clear ou compact), `handoffs.picked`, `haiku.summary` e `haiku.capture` (ok, rule ou failed), `summary.prepared`, `hook.prompt` (resumo entregue ou não) e `checkpoint.written`. Só entram números, booleanos e palavras curtas de uma lista fixa: nunca texto de conversa nem segredo. O formato leva `v: 1`; o leitor ignora linha quebrada e versão que não conhece. Falha ao registrar nunca trava a sessão.
- Comando `thinkback status <pasta> [--thinkback <pasta-pessoal>] [--projeto <cwd>] [--days N]`, só leitura: handoffs por status e por dia, resumos entregues, uso do Haiku, candidatos sugeridos e promovidos (memórias com `origin: LOG.md`), linhas do diário por semana ISO, memórias sem toque (mesma regra do `aging`) e uso do orçamento de 150 linhas do índice.
- `e2e/medir.sh`: medição com `claude -p` real num HOME temporário (handoff, resumo uma vez só, Haiku, candidatos, diário e retomada com `--resume`). Gasta cota; fora do CI.

## [0.4.0] - 2026-12-03

### Changed

- Primeiro passo da troca de nome para Thinkback: os marcadores que o código escreve na memória passam a ser `<!-- thinkback-format: N -->` e `<!-- thinkback-scope: ... -->`, e a marca de resumo entregue passa a ser `<!-- thinkback: entregue -->`. A leitura aceita os dois prefixos (`thinkback-` e `hypermemory-`), então memória e resumo já gravados continuam valendo sem migração. O CLI, o plugin `hypermemory-escopo` e a pasta `~/.claude/hypermemory` mantêm o nome por enquanto. Versão antiga do plugin ou do CLI não reconhece o marcador novo.
- Segundo passo da troca de nome para Thinkback: o CLI passa a ser `bin/thinkback` (`thinkback check | migrate | upgrade | init | aging`), o pacote vira `thinkback`, o plugin vira `thinkback-escopo` e o marketplace vira `thinkback`. README, PADRAO, BLOCO-AGENTE e as regras entregues pelo mod falam em Thinkback. `bin/hypermemory` continua existindo como atalho que repassa ao `thinkback`, para o link `~/.local/bin/hypermemory` de quem instalou antes não quebrar. **Quebra de instalação:** quem tem `hypermemory-escopo@hypermemory` ativo precisa trocar para `thinkback-escopo@thinkback`; o marketplace antigo deixa de listar o plugin quando for atualizado. Quem usa o CLI precisa ligar `bin/thinkback` no PATH (`ln -s <repo>/bin/thinkback ~/.local/bin/thinkback`), porque as mensagens do CLI agora mandam rodar `thinkback upgrade`. A pasta `~/.claude/hypermemory`, o repositório `JaimeJunr/hypermemory` e o nome do arquivo de trava `.hypermemory-write.lock` ficam como estão por enquanto.
- Terceiro passo da troca de nome para Thinkback: a memória pessoal e os resumos de sessão passam a viver em `~/.claude/thinkback` (antes `~/.claude/hypermemory`), no mod, no CLI, nas mensagens e na documentação. Os arquivos temporários e a trava de escrita ganham o prefixo `.thinkback-`. **Quebra:** quem tem a pasta antiga precisa movê-la (`mv ~/.claude/hypermemory ~/.claude/thinkback`) e, se quiser, deixar um link com o nome antigo. A leitura dos marcadores antigos (`hypermemory-format`, `hypermemory-scope`) e da marca `<!-- hypermemory: entregue -->` continua, de propósito: memórias já gravadas, inclusive repositórios de contexto compartilhados com `scope: shared`, dependem dela, e perdê-la desligaria a trava de escopo.

## [0.3.0] - 2026-11-24

### Changed

- Testes de `aging` e da captura passam a cobrir os limites (exatamente N dias, exatamente 280 bytes), o filtro de segredo e o kind desconhecido; o teste de kind usava uma palavra que o regex já recusava por outro motivo.

### Added

- Gates de commit, PR e CI: hooks locais com lefthook (Biome no commit; lint, tipos, tamanho e testes no push), modelo de PR, regra de CHANGELOG para mudança em `src/`, `mod/` ou `bin/`, `bun audit` e teste de mutação nos arquivos do diff (`scripts/mutate.ts`, `scripts/mutants.ts`).
- Comando `hypermemory aging <pasta> [--days N]` (padrão 180 dias): lista memórias sem toque, pela data mais recente entre `metadata.modified`, "conferido em/medido em" do corpo e a data do arquivo. `pinned: true`, `status: superseded` e handoffs ficam fora. Só aponta; não apaga nem edita, e sai com 0.
- Captura de candidatos a memória no mod: ao abrir a sessão, uma segunda chamada ao Haiku, sobre o mesmo registro do handoff, sugere até 3 fatos (`kind | texto`, até 280 bytes, sem cara de segredo). Eles entram no resumo da sessão anterior; nada é gravado na memória do projeto, e o agente decide o que promover.

## [0.2.0] - 2026-11-20

### Fixed

- Link do índice para fora da pasta da memória (`../arquivos/x.md`, `../CLAUDE.md`) passa no `check` quando o arquivo existe no repositório; antes era sempre recusado, e repos de contexto perdiam a navegação do índice para o resto do repo. Alvo inexistente continua reprovando.
- `init` e `upgrade` recusam, sem gravar, inserir marcador num `MEMORY.md` no teto de 150 linhas ou 25 mil bytes; antes gravavam e reprovavam o próprio `check`.

### Added

- Mod `hypermemory-escopo` entrega as regras do Hypermemory ao agente por um hook de comando na abertura da sessão, sem colar bloco no `CLAUDE.md`. Não usa `prompt.compose`: o `cc-plugin-sec-default` das organizações pula os hooks de mod que mexem no contexto.
- Resumo automático de sessão: o mod grava o handoff da sessão a cada turno e ao fechar (por regra, sem modelo), em `~/.claude/hypermemory/sessoes/<projeto>/`, e na abertura da próxima sessão prepara os até 3 handoffs abertos mais recentes, reescritos pelo Haiku (com fallback por regra), marcando-os `claimed`; o hook de comando entrega o resumo no primeiro prompt.
- Escopos `personal`, `project` e `shared` com marcador opcional na linha 2 de `MEMORY.md`. O formato da memória continua em 1, sem nova migração de formato.
- Comando `hypermemory init` para criar uma memória com escopo ou acrescentar o marcador a um índice existente.
- Opções de migração `--scope` para novos destinos e `--personal-dest` para encaminhar perfis do ai-memory à memória pessoal.
- Mod `hypermemory-escopo` em `mod/`, instalável pelo marketplace do repositório, que barra memória pessoal gravada por Write, Edit ou Bash numa pasta `shared`.
- Testes de invariante (todo comando que grava termina dentro do orçamento do índice ou recusa) e de contrato entre o mod e o validador, rodados no CI junto com os testes do mod.
- Validação do escopo `shared`, que rejeita memórias do tipo `user`, do kind `profile` e feedback marcado como pessoal, inclusive em subpastas como `archive/`.

## [0.1.0] - 2026-11-19

### Added

- Padrão sobre a memória nativa do Claude Code, com `PADRAO.md`, `BLOCO-AGENTE.md` e modelos de memória.
- Validador da pasta de memória.
- Migração de memórias do OptMem e do ai-memory.
- Teste de ponta a ponta com `claude -p`.
- Verificações de qualidade e integração contínua.
- Formato de memória 1 e comando `hypermemory upgrade` com prévia e backup.

Formato da memória: 1

[Unreleased]: https://github.com/JaimeJunr/thinkback/compare/v0.5.0...HEAD
[0.5.0]: https://github.com/JaimeJunr/thinkback/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/JaimeJunr/thinkback/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/JaimeJunr/thinkback/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/JaimeJunr/thinkback/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/JaimeJunr/thinkback/releases/tag/v0.1.0
