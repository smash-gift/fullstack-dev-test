# Plano de ação — Teste Full Stack Developer AI-First (Smash)

Enunciado: https://github.com/smash-gift/fullstack-dev-test

> **Para o Claude Code (leia primeiro):**
> 1. O **brainstorm** foi feito em 2026-12-10: as decisões estão na seção **2**.
> 2. A seção **1 (Decisões fixas)** já está decidida: não reabra sem me perguntar.
> 3. Depois do brainstorm, atualize este plano com as minhas respostas e siga as
>    fases da seção 11, **uma fase por vez**, usando o **agente especialista** indicado.
> 4. Ao fim de cada fase: rode lint, typecheck e testes, mostre o resumo e faça
>    **um commit por fase**. Não avance com teste quebrado.
> 5. Código, comentários, README e commits em **inglês**.
> 6. Segredos (chave do Gemini, senhas de seed, credenciais de nuvem) ficam
>    **só** em arquivos `.env` (no `.gitignore`). Nunca em
>    código, log, teste, seed versionado ou README.

---

## 0. Resumo do que pedem (e o que estamos acrescentando)

| Item | Pedido no teste? |
|---|---|
| Backend Node/TS **separado** do Next.js | ✅ |
| `occasion` + `relationship` → 2–3 sugestões curtas via LLM | ✅ |
| LLM OpenAI **ou Google AI** → **Gemini** | ✅ |
| Chave do LLM **nunca** no navegador | ✅ |
| Falha do LLM → **fallback seguro** | ✅ |
| Front Next.js App Router: loading / sucesso / erro, mobile, URL configurável | ✅ |
| README com execução, arquitetura, trade-offs e **uso de IA** | ✅ |
| Rate limit, cache, testes | Opcional / valorizado |
| **Firebase (Firestore + Auth)** — stack da Smash | ➕ Nosso acréscimo |
| **Multi-tenant compartilhado** (mesmo banco, dados separados por tenant) | ➕ Nosso acréscimo |
| **API stateless rodando em réplicas** | ➕ Nosso acréscimo |
| **Resiliência completa** (backoff exponencial + jitter, circuit breaker, bulkhead) | ➕ Nosso acréscimo (o teste pede só o fallback) |
| **Feedback 👍/👎** por sugestão, persistido por tenant | ➕ Nosso acréscimo (baixa prioridade) |

⚠️ **Escopo:** o teste estima 4–6 h. Com os acréscimos, a estimativa fica em
**~10–12 h** (sem Terraform). O risco é o avaliador ver exagero. Como mitigar: o fluxo
obrigatório funciona **primeiro**, o código continua fácil de ler e o README
explica **por que** cada acréscimo existe (cenário real da Smash: várias
empresas parceiras, cada uma com sua voz de marca e sua cota).

---

## 1. Decisões fixas

| Tema | Decisão |
|---|---|
| LLM | **Gemini**, SDK oficial **`@google/genai`**, modelo **Flash** (confirmar o estável atual; nome em `GEMINI_MODEL`) |
| Saída do LLM | `responseMimeType: "application/json"` + `responseSchema`, validada de novo com **zod** |
| Banco | **Firestore**, rodando no **Firebase Emulator Suite** com projeto **`demo-smash`** (sem conta e sem login) |
| Autenticação | **Firebase Auth** (emulador), com **custom claim `tenantId`** |
| Autorização | **Sem RBAC** (ver seção 7): todo usuário autenticado do tenant pode gerar sugestões; isolamento por tenant obrigatório |
| Multi-tenant | **Compartilhado**: mesmo banco, dados sob o caminho `tenants/{tenantId}/...` (seção 5) |
| Acesso ao Firestore | **Só pelo backend** (Admin SDK). Security Rules negam qualquer acesso direto do navegador |
| Stateless | Nada que precise ser compartilhado fica na memória do processo; estado em **Firestore** e **Redis** (seção 6) |
| Réplicas | `docker compose` com **2+ réplicas da API** atrás do **Traefik** |
| Arquitetura do backend | **Monolito modular** + **DDD** + **SOLID** + **hexagonal por módulo** (seção 4) |
| Resiliência | Timeout por tentativa + prazo total, retry com **backoff exponencial + full jitter**, **circuit breaker**, **bulkhead**, fallback (seção 8), com **`cockatiel`** |
| Infra como código | **Sem Terraform** (decisão 17): produção só descrita no README |
| Validação | **zod** na entrada HTTP, saída do LLM e contrato do front |
| Front | Next.js App Router + TS, UI / API client / estado separados |
| Testes | Vitest, Testing Library, Playwright; Gemini sempre mockado; Firestore e Auth **nos emuladores**; Redis real (Docker/Testcontainers) |
| Logs | **pino** com `requestId`, `tenantId`, `replicaId`, `latencyMs`, `source`, `promptVersion` |
| Trabalho | Um **agente especialista por fase** (seção 10) |

### Particularidades do Gemini

| Situação | Tratamento |
|---|---|
| `429 RESOURCE_EXHAUSTED` | Retry com backoff + jitter → fallback |
| `500` / `503 UNAVAILABLE` | Retry → fallback |
| `400` / `401` / `403` | Sem retry → fallback + log `error` |
| `finishReason: SAFETY` | Sem retry → fallback |
| JSON fora do schema / < 2 itens / texto longo | Sem retry → fallback |
| Timeout | Retry → fallback |

A cota do Gemini é **uma só para todos os tenants**: por isso existe cota por
tenant, para um tenant não consumir tudo (*noisy neighbor*).

---

## 2. Decisões do brainstorm (fechadas em 2026-12-10)

| # | Pergunta | Decisão |
|---|---|---|
| 1 | Framework do backend | **Fastify em container** (réplicas no compose, testes com `inject()`) |
| 2 | Front → backend | **Route Handler (BFF)** no Next.js |
| 3 | Resposta quando o LLM falha | **200 + `source: "fallback"`** |
| 4 | Timeout / retry / circuit breaker | **Valores da seção 8**, com **timeout de 4 s por tentativa** |
| 5 | Rate limit | **60/min por tenant + 10/min por usuário**, no Redis |
| 6 | Cache | **Redis, TTL 1 h**; Regenerate ignora e sobrescreve o cache |
| 7 | Entrada | **Listas + "Other" com texto livre** (até 40 caracteres, delimitado como dado no prompt, nunca logado) |
| 8 | Parâmetros extras | **`locale` escolhido pelo usuário**; `tone` vem da config do tenant |
| 9 | Como o tenant é identificado | **Claim `tenantId`** é a fonte da verdade; subdomínio só escolhe a tela de login; diferente do claim → 403 |
| 10 | Token no front | **Session cookie `httpOnly` via BFF** (`createSessionCookie`) |
| 11 | O que é persistido por tenant | **Config, templates de fallback, histórico com tokens e feedback do usuário** (👍/👎 por sugestão — acréscimo, Story de baixa prioridade) |
| 12 | Load balancer | **Traefik** |
| 13 | Circuit breaker | **Por réplica** |
| 14 | Réplicas e tenants de demo | **2 réplicas; `acme` (caloroso, en) e `globex` (formal, pt-BR)** |
| 15 | Limites de arquitetura no CI | **dependency-cruiser** |
| 16 | Biblioteca de resiliência | **`cockatiel`** (`timeout`, `retry` + `ExponentialBackoff` com `fullJitterGenerator`, `CountBreaker`, `bulkhead`, `wrap`) + ajuste próprio para `Retry-After` |
| 17 | Terraform | **Sem Terraform.** Arquitetura de produção só descrita no README ("What I'd do next") |
| 18 | Tela de admin | **Nenhuma**; config dos tenants via script de seed |
| 19 | Repositório | Desenvolvimento **neste repositório** (board e histórico aqui); no fim, **fork** de `smash-gift/fullstack-dev-test`, branch `solution/fullstack-test`, PR lá (com autorização) |

### Modelo de trabalho (Scrum + especialistas)

- **Board** no GitHub Project: **Epic > Story > Task** (sub-issues + labels), colunas **Todo / In Progress / Done**.
  O especialista move a sua task para In Progress ao começar e para Done depois de gate + revisão + commit;
  Story e Epic acompanham a primeira e a última task.
- **Código** escrito pelo agente especialista da seção 10, uma fase por vez, em TDD.
- **Revisão** (como no sistema-teg), em paralelo e só leitura: `critical-adversarial-review` (principal),
  `code-reviewer` e `revisor-regras-smash` (regras deste plano); `security-auditor` nas fases de auth/isolamento.
  Achado confirmado volta ao especialista dono do arquivo. Depois, gate `quality-gates` (lint, typecheck, testes).
- **Contexto**: **CodeGraph** (`codegraph_explore`, atualiza sozinho) no lugar do code-review-graph.
  **cartographer** atualiza `docs/CODEBASE_MAP.md` ao fechar cada Story; **archify** gera os diagramas em
  `docs/diagramas/` (arquitetura, hexágono por módulo, sequência de sugestão e de login, ERD do Firestore,
  estados do breaker).
- **README** ganha a seção **"How we work (AI-first workflow)"** descrevendo esse fluxo.

---

## 3. Visão geral

```text
Navegador (acme.localhost:3000)
   │  login com Firebase Auth (emulador) → BFF troca o ID token por session cookie httpOnly
   ▼
Next.js (Route Handler / BFF) ── repassa o session cookie para a API
   ▼
Traefik (load balancer)
   ├──► API réplica 1 ─┐
   └──► API réplica 2 ─┤   (stateless, idênticas)
                       ├──► Firebase Auth (verifica o cookie e lê o claim tenantId)
                       ├──► Firestore: tenants/{tenantId}/...
                       ├──► Redis: cache, rate limit, cota
                       └──► Gemini (timeout, retry, breaker, bulkhead) ──► fallback do tenant
```

---

## 4. Onde fica a arquitetura hexagonal

> **Atualização (revisão de arquitetura, 2026-12-10):** `fallback-catalog` vira a porta `FallbackProvider` dentro
> de `suggestions`; `shared` se divide em `shared/kernel` e `shared/platform`; health, rate limit, cockatiel e
> isolamento foram refinados. Onde este plano divergir, vale a seção "Refinamentos" do
> [design](superpowers/specs/2026-12-10-smash-gift-messages-design.md).

### A regra

- O **centro** (domínio + aplicação) não conhece Fastify, Gemini, Firestore, Firebase Auth nem Redis.
- O **centro define as portas** (interfaces) do que precisa.
- **Adaptadores** ficam na borda.
- **Cada módulo tem o seu próprio hexágono.**

### Os dois lados

| Lado | O que é | Adaptadores neste projeto |
|---|---|---|
| **Entrada (driving)** | Quem **chama** o centro | Rotas Fastify, middleware de autenticação, scripts de seed/provisionamento, testes |
| **Saída (driven)** | O que o centro **usa** | Gemini, repositórios Firestore, Firebase Auth (verificação de token), Redis, relógio, gerador de ID |

### Mapa por módulo

| Módulo | Portas de entrada | Portas de saída | Adaptadores de saída |
|---|---|---|---|
| `tenancy` | `GetTenant`, `ProvisionTenant` | `TenantRepository`, `UserProvisioner` | `FirestoreTenantRepository`, `FirebaseAuthUserProvisioner` (cria usuário e grava o claim `tenantId`) |
| `identity` | `AuthenticateRequest` | `TokenVerifier` | `FirebaseSessionCookieVerifier` |
| `suggestions` | `SuggestMessages` | `MessageGenerator`, `SuggestionCache`, `SuggestionHistoryRepository`, `UsageQuota` | `GeminiMessageGenerator` (+ decorators), `RedisSuggestionCache`, `FirestoreSuggestionHistoryRepository`, `RedisUsageQuota` |
| `fallback-catalog` | `GetFallbackMessages` | `FallbackTemplateRepository` | `FirestoreFallbackTemplateRepository` + templates padrão em código |
| `shared` | — | `Clock`, `IdGenerator`, `Logger` | implementações simples |

### Regras

- Um módulo só usa outro pela **API pública** (`index.ts`); verificado no CI.
- O tenant é descoberto **na borda** e chega ao use case como `TenantContext`
  explícito (`tenantId`, `settings`, `userId`). **Sem variável global.**
- **Trocar Firestore por Postgres ou MongoDB = trocar adaptadores.** Domínio e use cases não mudam.
- **Frontend não usa hexagonal**: componentes, hooks e `lib/api-client` bastam.

### Estrutura de pastas

```text
/
├─ backend/src/
│  ├─ main.ts                      # composition root
│  ├─ modules/
│  │  ├─ tenancy/{domain,application,adapters/{in,out},index.ts}
│  │  ├─ identity/...
│  │  ├─ suggestions/
│  │  │  ├─ domain/                # Occasion, Relationship, GiftMessage, SuggestionSet, BrandVoice
│  │  │  ├─ application/           # SuggestMessages + ports/
│  │  │  ├─ adapters/in/http/      # rotas, schemas zod, mappers
│  │  │  ├─ adapters/out/{gemini,redis,firestore}/
│  │  │  └─ index.ts
│  │  ├─ fallback-catalog/...
│  │  └─ shared/                   # resilience, logger, config, errors, firestore client, redis client
│  └─ scripts/seed.ts              # cria tenants e usuários no emulador
├─ web/
├─ firebase/
│  ├─ firebase.json                # emuladores (Firestore, Auth) e portas
│  ├─ firestore.rules              # nega tudo para o navegador
│  └─ firestore.indexes.json
├─ docker-compose.yml
└─ README.md
```

### SOLID (resumo)

| Princípio | Onde |
|---|---|
| S | Cada adaptador faz uma coisa |
| O | Novo LLM ou novo banco = novo adaptador |
| L | **Testes de contrato** por porta (adaptador real × fake) |
| I | Portas pequenas |
| D | Use cases dependem de portas; `main.ts` injeta |

---

## 5. Multi-tenant compartilhado no Firestore

### Modelo de dados

```text
tenants/{tenantId}                          ← nome, status, brandVoice, defaultTone, defaultLocale, monthlyQuota
tenants/{tenantId}/fallbackTemplates/{id}   ← occasion, relationship, locale, text
tenants/{tenantId}/suggestionRequests/{id}  ← occasion, relationship, locale, source, suggestions, inputTokens,
                                               outputTokens, latencyMs, promptVersion, userId, createdAt
```

Escolhemos **caminho por tenant** (`tenants/{tenantId}/...`) em vez de um campo
`tenantId` em documentos soltos: é mais difícil esquecer o filtro e fica fácil
exportar ou apagar um tenant.

### Isolamento

| Risco | Defesa |
|---|---|
| **Admin SDK ignora Security Rules** | O isolamento é **do nosso código**: uma classe base `TenantScopedRepository` só expõe `collection(tenantContext, nome)` e sempre monta `tenants/{tenantId}/...`. Nenhum adaptador acessa `db.collection()` direto (regra de lint) |
| Navegador acessando o Firestore direto | `firestore.rules` com `allow read, write: if false` em tudo |
| `tenantId` vindo do usuário | `tenantId` vem **só do claim verificado** do token, nunca do corpo, query ou header |
| Subdomínio diferente do claim | 403 |
| Cache misturado | Chave do cache inclui `tenantId` |
| Um tenant esgotar o Gemini | Cota e rate limit **por tenant** no Redis |

### Cuidados do Firestore

- **Índices compostos** versionados em `firestore.indexes.json`.
- **Cobrança por leitura**: histórico paginado; config do tenant com cache curto no Redis.
- **Sem contador em documento único** (limite de escrita por documento): contadores no Redis.
- Documento até 1 MiB: histórico em subcoleção, nunca array crescendo.

### Comparação para o README

| | **Compartilhado (escolhido)** | Schema/banco por tenant |
|---|---|---|
| Custo e operação | **Menor** | Maior |
| Isolamento | Lógico, garantido no código + testes | Mais forte |
| No Firestore | **Natural** (caminho por tenant) | Não existe schema; só projeto por tenant |
| Por que escolhemos | Volume de dados pequeno, mesma estrutura para todos, stack da Smash | — |

---

## 6. Stateless e réplicas

| Estado | Onde fica |
|---|---|
| Cache de sugestões | **Redis** (`sugg:{tenantId}:{hash}`) |
| Rate limit (tenant e usuário) | **Redis** (`@fastify/rate-limit` com store Redis) |
| Cota mensal por tenant | **Redis** (contador) + total no histórico do Firestore |
| Config do tenant | Firestore + cache curto no Redis |
| Sessão do usuário | **Nenhuma no servidor**: session cookie assinado, verificado em cada requisição por qualquer réplica |
| Circuit breaker e bulkhead | **Por réplica** (de propósito) |

Requisitos de cada réplica:
- Configuração só por variáveis de ambiente (`FIRESTORE_EMULATOR_HOST`,
  `FIREBASE_AUTH_EMULATOR_HOST`, `REDIS_URL`, `GEMINI_API_KEY`...).
- `GET /health/live` e `GET /health/ready` (Firestore e Redis respondendo).
- **Graceful shutdown** no `SIGTERM`.
- Log com `replicaId` para provar o balanceamento.

Docker Compose: `firebase-emulators` (imagem com Java + firebase-tools),
`redis`, `api` (`deploy.replicas: 2`), `traefik`, `web`. Dockerfiles **multi-stage**.
Demonstração: derrubar uma réplica e o app continua respondendo.

---

## 7. Autenticação com Firebase Auth — e por que **não** RBAC

### Como funciona

1. O script de seed cria os tenants `acme` e `globex` e um usuário em cada um
   no **emulador do Auth**, gravando o **custom claim `tenantId`**.
2. O usuário faz login na tela (SDK do Firebase no navegador, contra o emulador).
3. O BFF recebe o ID token, chama a API, que cria um **session cookie** (`createSessionCookie`)
   e o BFF guarda em cookie `httpOnly`, `Secure`, `SameSite=Lax`.
4. Em cada requisição, a réplica verifica o cookie (`verifySessionCookie`), lê o
   `tenantId` do claim e monta o `TenantContext`.

| Status | Quando |
|---|---|
| 401 | Sem cookie, cookie inválido ou expirado |
| 403 | Tenant inativo ou subdomínio diferente do claim |

### Por que não RBAC (texto para o README)

> Atenção ao escrever: **Firebase Auth não substitui RBAC.** Firebase Auth é
> **autenticação** (quem é você); RBAC é **autorização** (o que você pode
> fazer). A autorização que existe aqui é **por tenant** (só acessa os dados
> do próprio tenant), não por papel. Não usamos RBAC porque não há papéis
> diferentes a separar — não porque o Firebase Auth faça esse papel.

- **O teste tem uma única ação de usuário:** gerar sugestões. Não há
  funcionalidades com níveis de acesso diferentes (admin, leitor etc.).
  RBAC aqui seria complexidade sem regra de negócio que a justifique.
- **O que importa é o isolamento entre tenants**, e isso está garantido: o
  `tenantId` vem de um claim verificado e todo acesso a dados passa pelo
  repositório escopado por tenant, com testes provando o isolamento.
- **Firebase Auth cuida da parte difícil** de autenticação (senhas, proteção
  contra força bruta, tokens), em vez de implementarmos isso à mão.
- **Está pronto para evoluir:** quando surgirem papéis (ex.: admin do tenant
  editando a voz da marca), basta adicionar um claim `role` e uma porta
  `AuthorizationPolicy` na camada de aplicação, **sem mudar a arquitetura**.

### Outras camadas de segurança

| Camada | O que fazer |
|---|---|
| Cabeçalhos | `@fastify/helmet`; CSP no Next |
| CORS | Só a origem do front |
| Entrada | zod + limite de tamanho do corpo |
| Prompt injection | Campos delimitados como dados; voz da marca também tratada como dado |
| Saída do LLM | `safetySettings` do Gemini + validação de formato |
| Logs | Sem token, cookie, senha nem texto livre do usuário |
| CI | `npm audit` + **gitleaks**; Trivy na imagem Docker |

---

## 8. Resiliência

### Retry com backoff exponencial + full jitter

```text
espera = aleatório(0, min(teto, base × 2^tentativa))
base = 200 ms, teto = 2 s, até 2 retries, prazo total 10 s
```

- **Jitter** evita que todas as réplicas tentem de novo no mesmo instante (*thundering herd*).
- Timeout de **4 s por tentativa** (`timeout(4000, TimeoutStrategy.Cooperative)` repassando o `AbortSignal` ao SDK); prazo total de 10 s num `timeout` externo.
- Retry só em erro **transitório** (timeout, 429, 500, 503) com `ExponentialBackoff` + `fullJitterGenerator` do `cockatiel`.
- **`Retry-After`** (ajuste próprio, ~20 linhas): se o 429 trouxer o header e a espera couber no prazo total, espera
  esse tempo; se não couber, vai direto ao fallback.
- Testes com **fake timers** do Vitest → determinísticos.

### Circuit breaker

```text
FECHADO ──(> 50% falhas nas últimas 20, mín. 10 — CountBreaker)──► ABERTO
ABERTO ──(30 s)──► MEIO-ABERTO ──(1 chamada de teste ok)──► FECHADO
                               └─(falhou)──► ABERTO
```

- Aberto → fallback na hora, sem chamar o Gemini.
- Mudança de estado → log `warn` com `replicaId`.

### Bulkhead

No máximo **10 chamadas simultâneas ao Gemini por réplica**, fila de 20, depois fallback (`bulkhead(10, 20)`).
Composição: prazo total → bulkhead → breaker → retry → timeout (ver "Ordem dos decorators").

### Ordem dos decorators

```text
SuggestMessages ─► Prazo 10 s ─► Bulkhead ─► CircuitBreaker ─► Retry ─► Timeout 4 s ─► GeminiMessageGenerator
```

Bulkhead por fora do breaker: fila cheia nunca vira amostra do breaker (sobrecarga local não é falha do
Gemini), e com o circuito aberto a chamada falha rápido e devolve a vaga. O breaker fica por fora do retry:
a operação inteira conta como 1 sucesso ou 1 falha. O timeout fica por dentro do retry (cada tentativa tem seu
prazo, Cooperative, com `AbortSignal`). O prazo total de 10 s é o mais externo: fila do bulkhead e esperas do
backoff contam contra ele. Abort do chamador não é amostra do breaker. Decisão registrada no design (#21).

### Quando cai uma dependência

| Cai | Comportamento |
|---|---|
| Gemini | Retry → breaker → fallback do tenant |
| Redis | Segue sem cache; rate limit **fail-open** com limite local conservador; log `error` |
| Firestore | `/health/ready` falha e o Traefik tira a réplica; se só o histórico falhar, a sugestão é entregue e a perda é logada |
| Firebase Auth | Sem verificação não há acesso: 503 com mensagem amigável (falha **fechada**) |
| Backend inteiro (visto pelo BFF) | Timeout no BFF e mensagem amigável com "Try again" |

### Observabilidade

`retries_total`, `fallback_total{reason}`, `circuit_state`,
`bulkhead_rejected_total`, latência P50/P95 do Gemini (logs; `/metrics` se sobrar tempo).

---

## 9. Terraform — fora do escopo (decisão 17)

Não haverá Terraform. A arquitetura de produção (Cloud Run para API e web, Secret Manager para
`GEMINI_API_KEY`, Memorystore, Artifact Registry, Firestore com índices e regras) fica descrita no README,
em "What I'd do next".

---

## 10. Agentes especialistas por fase

A sessão principal orquestra, passa a cada agente só o trecho do plano que
importa, revisa e roda os testes. Dois agentes **nunca** editam os mesmos arquivos.

| Fase | Agente |
|---|---|
| Revisão do desenho antes de codar | `architect-reviewer` |
| Setup do monorepo | `typescript-pro` |
| Firebase (emuladores, regras, índices, seed, Admin SDK, Auth) | `backend-developer` |
| Domínio + aplicação | `typescript-pro` |
| Adaptador Gemini + prompt | `llm-architect` |
| Resiliência + Redis + HTTP | `backend-developer`, revisado por `sre-engineer` |
| Autenticação e isolamento por tenant | `security-engineer` |
| Docker multi-stage, Compose, Traefik, réplicas | `docker-expert` |
| Testes do backend | `test-automator` |
| Frontend | `nextjs-developer` (+ `react-specialist`) |
| Testes do front + E2E | `test-automator` |
| Acessibilidade e mobile | `accessibility-tester` |
| CI (GitHub Actions) | `devops-engineer` |
| Revisão de cada task | `critical-adversarial-review` + `code-reviewer` + `revisor-regras-smash` (+ `security-auditor` em auth/isolamento) |
| Diagramas | archify (`docs/diagramas/`) |
| Mapa do código | cartographer (`docs/CODEBASE_MAP.md`, ao fechar cada Story) |
| Revisão final | `code-reviewer` + `security-auditor` |
| README | `technical-writer` (menos "How I used AI") |

Se um agente não existir, usar `general-purpose` com o papel no prompt.

---

## 11. Fases de execução (~10–12 h)

| Fase | O que | Pronto quando |
|---|---|---|
| 0 | Brainstorm (seção 2) + atualizar o plano + design + board | Decisões fechadas ✅; board criado |
| 1 | Monorepo neste repositório, lint/typecheck/test, dependency-cruiser | Comandos rodam na raiz |
| 2 | Firebase: emuladores (`demo-smash`), regras, índices, seed com `acme` e `globex` | Emuladores sobem; seed cria tenants e usuários com claim |
| 3 | Módulos `tenancy` e `identity` (session cookie, `TenantContext`, 401/403) | Testes verdes |
| 4 | Domínio + aplicação de `suggestions` e `fallback-catalog` | Testes de domínio verdes |
| 5 | Adaptador Gemini + prompt com voz da marca | Chamada autenticada no `acme` traz sugestões no tom do `acme` |
| 6 | Resiliência + Redis (cache, rate limit, cota) + histórico + logs | Sem chave do Gemini → fallback do tenant |
| 7 | Dockerfiles multi-stage, Compose, Traefik, **2 réplicas**, health, shutdown | Requisições alternam entre réplicas; derrubar uma não quebra |
| 8 | Testes do backend (seção 12) | Verdes |
| 9 | Frontend: login, tela principal | `acme` e `globex` funcionam ponta a ponta, inclusive em 375 px |
| 10 | Testes do front + E2E | Verdes |
| 11 | Feedback 👍/👎 (API + Firestore + UI) — baixa prioridade | Feedback gravado em `tenants/{tenantId}/feedback` |
| 12 | CI + revisão final | CI verde, nada crítico |
| 13 | README + diagramas archify + fork `smash-gift/fullstack-dev-test` (branch `solution/fullstack-test`) + PR | README seguido do zero funciona; PR aberto (com autorização) |

**Ordem de segurança:** se o tempo apertar, as fases 1, 4, 5, 6 (sem Redis) e
9 (sem login) já entregam tudo o que o teste **exige**. Firebase, réplicas e
feedback vêm em seguida.

---

## 12. Testes obrigatórios do backend

**Fluxo e fallback**
- Caminho feliz → `source: "llm"`, 2–3 itens.
- Timeout, 429, 503 → retry → fallback; JSON inválido, SAFETY, 400/401/403 do Gemini → fallback sem retry.
- Cache → `source: "cache"`; chave separada por tenant.
- Erro nunca contém stack nem mensagem do provedor.

**Isolamento e autenticação** (emuladores do Firestore e do Auth)
- Usuário do `acme` nunca lê histórico, config ou templates do `globex`.
- `tenantId` enviado no corpo/header é ignorado; vale só o claim.
- Sem cookie / cookie inválido → 401; subdomínio diferente do claim → 403; tenant inativo → 403.
- `firestore.rules`: acesso direto do navegador negado (`@firebase/rules-unit-testing`).
- Nenhum adaptador acessa coleção fora de `tenants/{tenantId}` (teste + regra de lint).

**Stateless / réplicas**
- Rate limit e cota compartilhados entre 2 instâncias da API (mesmo Redis).
- Sessão criada numa instância é aceita na outra.

**Resiliência** (relógio e `random` falsos)
- Esperas do backoff entre 0 e `min(teto, base × 2^n)`; para no prazo total; respeita `Retry-After`.
- Breaker: fechado → aberto → meio-aberto → fechado / aberto.
- Bulkhead: 11ª chamada espera; acima da fila → fallback.
- Redis fora → sugestões continuam sem cache.

**Domínio e contratos**
- Value Objects rejeitam valores inválidos; testes de contrato das portas.

---

## 13. Roteiro do README (em inglês)

1. Overview (print ou GIF com os dois tenants).
2. How to run (local com Docker; **nenhuma conta Firebase ou Google Cloud**)
   - Pré-requisitos: Node 20+, Docker, chave do Gemini (opcional: sem ela, tudo vira fallback).
   - Passos: copiar `.env.example` → `docker compose up` → seed → abrir
     `acme.localhost:3000` / `globex.localhost:3000` com os usuários de demo.
   - Rodar sem chave do Gemini para ver o fallback; `npm test`, `npm run test:e2e`.
3. Architecture: diagramas do archify (`docs/diagramas/`) + Mermaid (seção 3), monolito modular, hexagonal por módulo, DDD e SOLID com o porquê.
4. Multi-tenancy: caminho por tenant, isolamento no código (Admin SDK ignora regras), comparação com schema/banco por tenant.
5. Stateless & scaling: o que foi para o Redis, réplicas, health, shutdown.
6. Authentication & **why not RBAC** (seção 7).
7. Resilience: `cockatiel` (por que biblioteca e não código próprio), fórmula do backoff com full jitter, `Retry-After`, breaker, bulkhead, ordem dos decorators, o que acontece quando cada dependência cai.
8. **How we work (AI-first workflow)**: board Scrum (Epic > Story > Task), agente especialista por task, três revisores (`critical-adversarial-review`, `code-reviewer`, revisor de regras), gates de qualidade, CodeGraph, cartographer e archify.
9. API contract.
10. Decisions & trade-offs: BFF, falha do LLM e resposta escolhida, Firestore × Postgres, prompt injection, **escopo maior que o pedido e por quê**.
11. Cost & caching: cache por tenant, cota, tokens no histórico (custo por tenant), modelo Flash, `maxOutputTokens`, context caching do Gemini, cobrança por leitura do Firestore.
12. Testing.
13. What I'd do next: deploy no Google Cloud (Cloud Run, Secret Manager, Memorystore, Terraform), RBAC com claim `role`, OpenTelemetry, avaliação de qualidade das mensagens.
14. **How I used AI** — escrito por você.

---

## 14. Contrato da API

`POST /v1/suggestions` — autenticado pelo session cookie (via BFF)

```json
{ "occasion": { "kind": "birthday" }, "relationship": { "kind": "other", "label": "Book club mentor" }, "locale": "en", "regenerate": false }
```

Resposta **200**:

```json
{
  "requestId": "b1f3...",
  "tenant": "acme",
  "source": "llm",
  "suggestions": [
    { "id": "1", "text": "Happy birthday! Here's to another year of adventures together." },
    { "id": "2", "text": "..." }
  ]
}
```

| Status | Quando |
|---|---|
| 400 `VALIDATION_ERROR` | Entrada inválida |
| 401 `UNAUTHORIZED` | Sem sessão válida |
| 401 `RECENT_SIGN_IN_REQUIRED` | Login com mais de 5 min ao criar a sessão (refazer o login) |
| 403 `FORBIDDEN` / `TENANT_INACTIVE` | Tenant diferente do claim ou inativo |
| 413 `PAYLOAD_TOO_LARGE` | Corpo acima do limite (16 KB) |
| 415 `UNSUPPORTED_MEDIA_TYPE` | `Content-Type` diferente de `application/json` |
| 404 `NOT_FOUND` | Rota inexistente |
| 429 `RATE_LIMITED` / `QUOTA_EXCEEDED` | Limite ou cota (header `Retry-After`) |
| 500 `INTERNAL_ERROR` | Erro inesperado nosso |
| 503 `AUTH_UNAVAILABLE` | Firebase Auth fora |
| — | Falha do **Gemini** vira **fallback** (decisão 3) |

Outros: `POST /v1/suggestions/{requestId}/feedback` (`{ "suggestionId": "1", "rating": "up" | "down" }`, 204;
grava em `tenants/{tenantId}/feedback`), `POST /v1/auth/session` (troca ID token por session cookie), `POST /v1/auth/logout`,
`GET /health/live`, `GET /health/ready`.

Formato de erro: `{ "requestId", "error": { "code", "message" } }`.

---

## 15. Transparência no uso de IA

Escreva você, com a verdade:
- Defini o plano, a arquitetura e as decisões antes de gerar código.
- Usei o Claude Code como orquestrador, com agentes especialistas por fase.
- **Decisões minhas:** [as do brainstorm, incluindo Firebase e não usar RBAC].
- **O que revisei ou corrigi:** [preencher].

Esteja pronto para explicar qualquer linha, principalmente o isolamento por
tenant com Admin SDK, as réplicas e os decorators de resiliência.

---

## 16. Checklist final antes do PR

- [ ] Fluxo obrigatório (Birthday + Friend) funciona ponta a ponta
- [ ] `acme` e `globex` isolados, com vozes diferentes
- [ ] Gemini fora → fallback do tenant, sem stack trace
- [ ] 2 réplicas atendendo; derrubar uma não quebra
- [ ] Rate limit, cota e sessão funcionam com as 2 réplicas
- [ ] Backoff com jitter e circuit breaker testados com relógio falso
- [ ] Feedback 👍/👎 gravado por tenant (se a fase 11 couber)
- [ ] Nenhum segredo no código, histórico do Git, log ou bundle do front
- [ ] Limites entre módulos verificados no CI
- [ ] Mobile ok (375 px)
- [ ] `lint`, `typecheck`, `test` e CI verdes
- [ ] README seguido do zero funciona, **sem conta Firebase**
- [ ] README tem "How we work" e os diagramas do archify
- [ ] "How I used AI" escrito por você
