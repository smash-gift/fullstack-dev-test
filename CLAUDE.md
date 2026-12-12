# CLAUDE.md

Guia para o Claude Code neste repositório.

## Projeto

**Technical Test — Full Stack Developer AI-First (Smash)**: sugestões de mensagens de presente via Gemini, multi-tenant.
Repositório `carlosbandelli/technical-test-full-stack-developer-ai-first` (público). Entrega final: fork de
`smash-gift/fullstack-dev-test`, branch `solution/fullstack-test`, PR (com autorização).

- **Design aprovado**: `docs/superpowers/specs/2026-12-10-smash-gift-messages-design.md` (vale sobre o plano).
- **Plano detalhado**: `docs/plano-teste-smash.md`. **Tasks**: `Plans.md`.
- **Stack**: monorepo npm (`backend/` Fastify + TS, `web/` Next.js App Router), Firestore + Firebase Auth nos
  emuladores (`demo-smash`), Redis, Gemini (`@google/genai`), cockatiel, Docker Compose com 2 réplicas + Traefik.
  Sem Terraform, sem RBAC.
- **Idioma**: código, comentários, commits, issues e README em **inglês**; conversa com o usuário em pt-BR.

## Codebase Overview

Monólito modular em `backend/src/modules/` (hexágono por módulo): `shared/kernel` (`TenantId`, `TenantContext`,
`Result`), `shared/platform` (config, logger, envelope de erro, Admin SDK, `TenantScopedRepository`, único ponto
de acesso cru ao Firestore), `health`, `suggestions` (domínio, `SuggestMessages` com single-flight, rota
`POST /v1/suggestions`, fallback do código + templates do tenant no Firestore). Seed só de emulador em
`backend/src/scripts/seed/`. `web/` ainda é esqueleto. Detalhes em [docs/CODEBASE_MAP.md](docs/CODEBASE_MAP.md)
(atualizado ao fechar S2 e S4).

## Como trabalhamos

- **Plano primeiro**: brainstorming (`superpowers:brainstorming`) → design aprovado em
  `docs/superpowers/specs/` → plano escrito junto (`/harness:harness-plan`, em `Plans.md`) → execução.
  Até o design e o plano estarem aprovados, propor e esperar o "pode".
- **No brainstorming, sempre discutir a arquitetura de escala** antes de fechar o design: o sistema roda em uma
  instância ou em réplicas (escala horizontal ou vertical)? Precisa ser stateless? Persistência (Postgres?),
  cache (Redis? cache-aside?), contêineres (Docker), orquestração (Kubernetes)? Registrar a decisão e o porquê.
- **Autonomia depois do plano aprovado**: seguir task após task sem pedir "pode" a cada uma. O que precisar de
  autorização (ações irreversíveis ou externas, publicação, decisões de produto) vai para
  `docs/superpowers/pendencias-autorizacao.md` e o trabalho segue no que não depende disso.
- **Board no GitHub** (Project #6): Epic > Story > Task (sub-issues + labels), colunas **Todo / In Progress /
  Done**, espelhando o `Plans.md`. **O especialista move o próprio card**: `python tools/board.py move <task>
  "In Progress"` ao começar e `python tools/board.py move <task> Done` depois de gate + revisão + commit (Story e
  Epic acompanham sozinhos). Task nova no `Plans.md` → `python tools/board.py create` (idempotente).
- **Revisão de cada task** (como no sistema-teg), em paralelo e só leitura: `critical-adversarial-review`
  (principal), `code-reviewer` e `revisor-regras-smash` (+ `security-auditor` em auth/isolamento). Achado
  confirmado volta ao especialista dono do arquivo; depois, gate `quality-gates`.
- **Uma task por vez**, executada por **subagente especialista** (ferramenta Agent). O Claude orquestra:
  passa o contexto, escolhe o subagente, verifica a entrega (testes, lint, typecheck, build), manda para os
  três revisores, devolve os achados ao especialista, commita e faz push (o especialista move o card).
- **TDD**: teste antes, visto falhando, depois verde. Gates de qualidade precisam falhar sob defeito
  deliberado (skill `quality-gates`).
- **Comentários**: explicam as decisões (o porquê), não o óbvio.
- **Git**: commit e push por task, sem pedir; histórico incremental real, nunca squash nem force-push.
  Commits com o e-mail noreply do GitHub.
- Segredos ficam em `.env` (gitignored). Nunca imprimir, copiar ou commitar.

## Arquitetura padrão

- **Desvio deste projeto** (design): hexágono por módulo com `adapters/in` (= `interface`) e `adapters/out`
  (= `infrastructure`); `shared/kernel` + `shared/platform`; frontend feature-based + Container/Presentational.
- **Backend**: POO + SOLID + DDD tático (entidade/aggregate root, value objects, erros de domínio, portas no
  domínio, application service, DTO + mapper, composition root com injeção de dependência), organizado como
  **monólito modular**: `src/modules/<modulo>/{domain,application,infrastructure,interface,ui}`, cada módulo com
  API pública (`index.ts` e `ui/index.ts`). Regra de dependência `interface → application → domain ←
  infrastructure`, garantida pelo linter e por um teste de arquitetura.
- **Frontend**: organizado por feature dentro do módulo, Container/Presentational (hooks de dados × componentes
  de apresentação), SOLID nos componentes; memoização onde fizer diferença, com teste quando for requisito.
- Desvios dessa base são decididos no brainstorming e registrados no design.

## Contexto para os subagentes

- Antes de cada task: consultar o **CodeGraph** (`codegraph_explore` com os símbolos/arquivos-alvo: fonte +
  chamadores + raio de impacto) e passar o resultado + `docs/CODEBASE_MAP.md` no prompt do subagente. O índice
  se atualiza sozinho (daemon); **não usar o code-review-graph neste projeto**.
- Ao fechar cada Story: atualizar o mapa do **cartographer** (`docs/CODEBASE_MAP.md`) e o diagrama do
  **archify** afetado (`docs/diagramas/`).

## Subagentes especialistas (globais, em `~/.claude/agents`)

| Tarefa | Subagente |
|---|---|
| Código Python / CLI | `python-pro`, `cli-developer` |
| TypeScript / Node | `typescript-pro`, `node-specialist` |
| API | `fastapi-developer`, `api-designer`, `backend-developer` |
| Banco de dados | `postgres-pro`, `sql-pro`, `database-optimizer` |
| Frontend | `frontend-developer`, `react-specialist`, `nextjs-developer` |
| Testes | `test-automator`, `qa-expert` |
| LLM / prompt | `llm-architect` |
| Segurança / SRE | `security-engineer`, `sre-engineer` |
| Acessibilidade | `accessibility-tester` |
| Revisão | `critical-adversarial-review` (skill), `code-reviewer`, `revisor-regras-smash` (projeto), `architect-reviewer`, `security-auditor` |
| Infra / CI | `docker-expert`, `kubernetes-specialist`, `devops-engineer`, `deployment-engineer` |
| Docs | `documentation-engineer`, `technical-writer`, `readme-generator` |
| Bugs | `debugger` |

## Ferramentas

- **CodeGraph** (MCP `codegraph` em `.mcp.json`, índice em `.codegraph/`): toda análise de código começa pelo
  `codegraph_explore`; ler arquivos só onde ele não cobre.
- **cartographer**: mapa em `docs/CODEBASE_MAP.md` (primeira indexação quando houver código).
- **archify**: diagramas de arquitetura/sequência/ERD em `docs/diagramas/`.
- **headroom**: compressão de saídas grandes (MCP global). **token-optimizer**: economia de contexto.
- **harness** e **superpowers**: plano, execução e revisão. **caveman**: respostas curtas. Texto para o usuário
  sempre em **português do Brasil**.
