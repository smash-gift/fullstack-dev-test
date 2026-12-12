# Design — Smash gift message suggestions (multi-tenant, AI-first)

Data: 2026-12-10 · Status: **aprovado em 2026-12-10** (refinado pela revisão de arquitetura) · Fonte detalhada: [`docs/plano-teste-smash.md`](../../plano-teste-smash.md)

## Objetivo

Teste técnico Full Stack Developer AI-First da Smash: o usuário informa `occasion` + `relationship` e recebe
2–3 mensagens curtas de presente geradas pelo **Gemini**, com **fallback seguro** quando o LLM falha. Acréscimos
conscientes: multi-tenant compartilhado com Firebase, API stateless em réplicas, resiliência completa e feedback.

## Arquitetura de escala (decisão registrada)

| Pergunta | Decisão | Por quê |
|---|---|---|
| Uma instância ou réplicas? | **Escala horizontal**: 2 réplicas da API atrás do **Traefik** | Demonstrar stateless e tolerância a falha de uma réplica |
| Stateless? | **Sim.** Sessão = session cookie assinado; cache, rate limit e cota no **Redis**; dados no **Firestore** | Qualquer réplica atende qualquer requisição |
| Exceção ao stateless | Circuit breaker e bulkhead **por réplica** | Padrão de mercado; não coloca o Redis no caminho crítico do LLM |
| Persistência | **Firestore** (emulador, projeto `demo-smash`), caminho `tenants/{tenantId}/...` | Stack da Smash; isolamento natural por caminho |
| Cache | **Redis cache-aside**, TTL 1 h, chave com `tenantId` | Corta custo do Gemini; sem mistura entre tenants |
| Contêineres | **Docker** multi-stage + **docker compose** | Avaliador roda tudo sem conta de nuvem |
| Orquestração | **Sem Kubernetes e sem Terraform** | Fora do escopo de 4–6 h; produção descrita no README |

## Componentes

```text
Navegador (acme.localhost:3000) → Next.js App Router (Route Handler = BFF, cookie httpOnly)
  → Traefik → API Fastify ×2 (monólito modular, hexagonal por módulo)
      → Firebase Auth (verifySessionCookie, claim tenantId)
      → Firestore tenants/{tenantId}/{config, fallbackTemplates, suggestionRequests, feedback}
      → Redis (cache, rate limit 60/min tenant + 10/min usuário, cota mensal)
      → Gemini Flash via cockatiel: wrap(CountBreaker, bulkhead(10,20), retry(full jitter, Retry-After), timeout 4 s), prazo 10 s
      → fallback do tenant (200 + source: "fallback")
```

Módulos: `tenancy`, `identity`, `suggestions` (inclui o fallback), `feedback`, `shared/kernel`, `shared/platform`. Fronteiras verificadas por
**dependency-cruiser** no CI.

### Backend: monólito modular (fora) + hexagonal por módulo (dentro)

- Um deploy só (Fastify), dividido em módulos que se falam apenas pelo `index.ts`.
- Cada módulo: `domain/` + `application/` (centro, com `ports/`) e `adapters/in` (HTTP) / `adapters/out`
  (Gemini, Redis, Firestore, Firebase Auth). **Desvio do molde**: `adapters/in` = `interface`,
  `adapters/out` = `infrastructure` — nomes do hexágono explícitos, mesma regra de dependência.
- **LLM trocável**: o use case depende da porta `MessageGenerator`; Gemini é um adaptador. Trocar por GPT =
  novo adaptador + `LLM_PROVIDER` no `main.ts`; resiliência, validação zod e teste de contrato não mudam.

### Frontend: feature-based + Container/Presentational

`app/` (rotas finas + Route Handlers do BFF) · `features/{auth,suggestions}` (hooks = container, components =
apresentação, `api.ts`) · `shared/` (ui, api-client, config). Sem hexagonal no front.

### Idioma

Código, comentários, commits e **README em inglês**, tanto neste repositório quanto no fork da Smash.

## Decisões do brainstorm

Ver tabela completa na seção 2 do plano. Resumo: Fastify em container · BFF · falha do LLM = 200 + `source` ·
resiliência com `cockatiel` (timeout 4 s, 2 retries, prazo 10 s, breaker 50%/20/mín. 10, bulkhead 10+20) +
`Retry-After` próprio · rate limit tenant+usuário · cache 1 h · listas + "Other" (40 chars) · `locale` do usuário,
tom do tenant · claim `tenantId` + subdomínio conferido · session cookie httpOnly · persiste config, templates,
histórico com tokens e feedback · sem RBAC, sem tela de admin, sem Terraform · tenants `acme` e `globex`.

## Contrato

`POST /v1/suggestions`, `POST /v1/suggestions/{requestId}/feedback`, `POST /v1/auth/session`,
`POST /v1/auth/logout`, `GET /health/live`, `GET /health/ready` — detalhes na seção 14 do plano.

## Modo de trabalho

Board Scrum (Epic > Story > Task) no GitHub Project; agente especialista por task movendo o card
Todo → In Progress → Done; revisão por `critical-adversarial-review` + `code-reviewer` + `revisor-regras-smash`;
gate `quality-gates`; contexto pelo **CodeGraph**; mapa pelo **cartographer**; diagramas pelo **archify**.
Tudo descrito no README em "How we work".

## Riscos

- **Escopo maior que o pedido** (~10–12 h × 4–6 h): mitigado pela ordem de segurança (fases 1, 4, 5, 6, 9 primeiro).
- **Admin SDK ignora Security Rules**: isolamento garantido em código (`TenantScopedRepository`) + testes + lint.
- **Emuladores Firebase exigem Java**: rodam dentro de contêiner, o avaliador não instala Java.

## Refinamentos da revisão de arquitetura (2026-12-10)

Ajustes técnicos que não reabrem decisões do dono:

| # | Ajuste |
|---|---|
| 1 | **Fluxo obrigatório desacoplado do Firebase**: fallback com templates padrão em código; rota `POST /v1/suggestions` testada com plugin de auth falso que injeta `TenantContext`; auth real pluga depois |
| 2 | Imagem Docker do `web` só depois do app Next existir |
| 3 | **Composition root** como task própria, com teste `inject()` ponta a ponta. `GEMINI_API_KEY` **opcional**: sem ela, `DisabledMessageGenerator` (erro permanente → fallback) |
| 4 | `/health/ready` reflete só o processo (boot ok, não está em shutdown); estado de Firestore/Redis vai no corpo, sem derrubar réplica (senão Redis fora = todas as réplicas fora) |
| 5 | cockatiel: `TimeoutStrategy.Cooperative` + `AbortSignal` repassado ao `@google/genai` (senão o bulkhead não limita a concorrência real); prazo total de 10 s **por fora** de tudo (conta fila do bulkhead) e o tempo restante chega ao ajuste de `Retry-After`; `handleWhen` do breaker exclui `BulkheadRejectedError`, SAFETY e erro de schema; 401/403 do Gemini contam como falha |
| 6 | Timeout do BFF ≈ 15 s (maior que os 10 s da API) e do Traefik coerente, para o usuário ver o fallback e não erro |
| 7 | Rate limit: por IP em `onRequest`; por tenant e por usuário em `preHandler`, depois da autenticação; `skipOnError: true` (fail-open) |
| 8 | Módulos: `shared/kernel` (`TenantId`, `TenantContext`, erros, `Clock`, `IdGenerator`) e `shared/platform` (clientes Firestore/Redis; proibido para `domain`/`application`); `BrandVoice` só em `tenancy`; `fallback-catalog` vira a porta `FallbackProvider` dentro de `suggestions` (evita ciclo); resiliência dentro de `suggestions/adapters/out/gemini` |
| 9 | Isolamento: lint barra `collection`, `doc`, `collectionGroup`, `getAll`, `runTransaction` fora do `TenantScopedRepository`; VO `TenantId` com `^[a-z0-9-]{1,40}$`; chave de cache inclui `promptVersion` e a versão da config do tenant; fallback não vai para o cache; feedback valida que o `requestId` é do próprio tenant |
| 10 | Subdomínio chega à API por `X-Forwarded-Host` vindo do BFF (API não exposta publicamente); BFF confere `Origin` (os subdomínios de `localhost` são o mesmo *site*, `SameSite` não separa tenants); cookie host-only; `Secure` por ambiente |
| 11 | Testes: `test:unit` (sem Java, roda em toda task) e `test:integration` (via `firebase emulators:exec` + Redis) |
| 13 | **Node 22 LTS** (`.nvmrc`, `engines >=22.12`): o Vitest 5 não suporta Node 20. Backend com `module`/`moduleResolution: NodeNext` (roda em Node ESM com imports `.js`); web com `Bundler` (Next.js) |
| 14 | O `index.ts` de um módulo exporta **só domínio + aplicação**; o composition root (`app.ts`/`main.ts`) importa os plugins HTTP direto de `adapters/in/http` e liga os adaptadores de saída. IDs persistidos (histórico, feedback) são **gerados no servidor**, nunca o `x-request-id` do cliente. Logs registram método + caminho **sem query string** (nada de texto livre do usuário) |
| 15 | **Contrato de entrada**: `occasion` e `relationship` são objetos `{ "kind": "<lista>" }` ou `{ "kind": "other", "label": "<texto livre>" }` (formato único; o domínio recebe o mesmo shape). **Ocasiões**: birthday, anniversary, wedding, graduation, new-baby, thank-you, congratulations, get-well, holiday, other. **Relações**: friend, partner, spouse, parent, child, sibling, grandparent, colleague, manager, client, teacher, other. **Locales**: `en`, `pt-BR`, `es`. Rótulo livre: NFKC, sem controle/formatação invisível (Cc, Cf exceto ZWJ, Co, Cn, Zl, Zp), sem delimitadores de prompt, 1–40 code points. Mensagem gerada: NFC, 1–240 code points |
| 12 | Cota mensal conta **só chamadas reais ao LLM** (cache e fallback não consomem); perda da cota se o Redis reiniciar sem AOF fica documentada |
| 16 | **Cache stampede** (2026-12-10, após a 4.3): pedidos iguais e simultâneos com o cache vazio não podem virar N chamadas ao Gemini (custo, cota da empresa e cota global). Duas camadas: (a) **single-flight por réplica** no `SuggestMessages`, por chave de cache; quem espera recebe o mesmo resultado sem consumir cota nem tokens e responde `source: "cache"` (ou `"fallback"` se o líder caiu no fallback); `regenerate` fica fora (pedido explícito de texto novo). (b) **Lock distribuído no Redis** (porta `GenerationLock`, `SET NX PX` com token, TTL = prazo de 10 s): só uma réplica gera; as outras consultam o cache por até ~3 s e, sem resposta, geram mesmo assim; Redis fora = sem lock (fail-open). Uma negativa de cota do líder é compartilhada com os seguidores (mesmo tenant, mesma cota), e a 6.7 deve manter isso |
| 17 | **CI/CD independente por app** (2026-12-10): `api` (backend) e `web` são deployáveis separados; mudar um não pode redeployar o outro (sem efeito cascata nem deploy fantasma). Um workflow por app, disparado só pelo que afeta aquele app: **Turborepo** (`turbo run --affected` + `turbo prune --docker`) decide o afetado pelo grafo de dependências e pelo **lockfile podado por workspace**, porque um `paths` filter puro dispara os dois a cada mudança no `package-lock.json` da raiz. Imagem própria por app, tag `<app>-<sha>`, versão independente. **Sem pacote de código compartilhado entre `web` e `backend`** (acoplaria os deploys): o contrato é a API `/v1` versionada, verificada por teste de contrato do lado do BFF e mudanças só compatíveis (expand/contract). Publicar imagem/deploy real exige autorização (pendências) |
| 18 | **Sessão** (2026-12-11, task 3.2): a API devolve o session cookie no corpo e o BFF o grava; o BFF o repassa como `Authorization: Bearer`; expira em 5 dias; o login precisa ter no máximo 5 min (`auth_time`); `checkRevoked` em toda requisição (uma chamada ao Auth por requisição); o logout revoga todas as sessões do usuário; trocar o claim `tenantId` de um usuário exige `revokeRefreshTokens` |
| 19 | **Hook de auth** (2026-12-11, task 3.3): `onRequest`, allowlist pública exata (`/health/live`, `/health/ready`, `/v1/auth/session`, `/v1/auth/logout`); caminho desconhecido sem sessão → 401 antes do 404; `X-Forwarded-Host`: primeiro valor, a primeira label precisa ser igual ao claim verificado (o subdomínio só confirma, nunca define o tenant); uma chamada ao Auth + uma leitura do tenant por requisição |
| 20 | **Composition root ampliado** (2026-12-11, task 5.3): inclui também `backend/src/composition/` (fábricas como `createMessageGenerator`, o ponto de troca de `LLM_PROVIDER`); `main.ts`/`app.ts` as chamam. O cliente Gemini fixa `vertexai=false` e a URL pública da API, para que variáveis de ambiente não redirecionem a chave |
| 21 | **Ordem das políticas de resiliência** (2026-12-11, task 6.1): prazo total 10 s → bulkhead → breaker → retry → timeout por tentativa (Cooperative, com `AbortSignal`). Refina a ordem anterior (breaker por fora do bulkhead): com o bulkhead por fora, a rejeição por fila cheia nunca chega ao breaker (sobrecarga local não é falha do provedor); o breaker conta **1 amostra por chamada**, depois dos retries; fila do bulkhead e esperas do backoff contam contra o prazo total (a espera é limitada ao que resta e libera a vaga no prazo); abort do chamador ou do prazo não é amostra do breaker; o breaker abre com **> 50 %** de falhas (comparação estrita do `CountBreaker`), janela 20, mínimo 10. `Retry-After` só é honrado se `dica + 1 s <= tempo restante`. |
| 22 | **Rate limit, refinamentos** (2026-12-11, task 6.3): o limite por IP roda em `onRequest` e o plugin é registrado **antes** do de auth (senão uma enxurrada sem sessão nunca é limitada e cada pedido custa uma verificação no Firebase); tenant 60/min e usuário 10/min valem só para `POST /v1/suggestions` (a rota cara), as outras rotas autenticadas têm só o limite por IP. Padrões: **IP 120/min** (um navegador legítimo faz poucas dezenas de chamadas por minuto, e o BFF repassa o IP real via `trustProxy` + X-Forwarded-For) e **`/v1/auth/*` 20/min por IP** (rotas públicas em que cada chamada vai ao Firebase Auth). Store próprio com contador no Redis (compartilhado entre réplicas) e, com o Redis fora, contador local conservador (máx/2 por réplica, LRU limitado) com trava de 5 s para não pagar o timeout de 200 ms em cada limitador; janela fixa (até 2x no limite entre janelas, aceito) |
| 23 | **Saúde, CORS e encerramento, refinamentos** (2026-12-12, task 6.5): **sem CORS na API**: o navegador só fala com o BFF (mesma origem), então o "CORS só para a origem do front" do plano fica substituído. O readiness do Firestore sai como `unknown`: um probe seria uma leitura cobrada que pode travar no gRPC; o readiness reflete só o processo (#4). HSTS desligado na API interna (TLS termina na borda); o drain e o timeout do encerramento cabem no `stop_grace_period` padrão do Docker (3 s + 5 s < 10 s) |
| 24 | **Lock distribuído, refinamentos** (2026-12-12, task 6.7, refina #16b): o líder lê o cache, adquire o lock (`SET NX PX`, TTL 10 s = prazo, token aleatório, release por compare-and-delete), relê o cache e só então consome cota: quem perde nunca gasta cota nem tokens. **Quem perde assume o lock**: a cada poll (200 ms) o perdedor lê o cache e tenta adquirir de novo; se o dono terminou sem gravar cache (fallback, 429, queda) o perdedor vira líder na hora, então no máximo uma réplica gera por vez, também no fallback. **Espera máxima 2 s** dentro do orçamento de 10 s por pedido: depois da espera o modelo recebe só o que sobrou (`AbortSignal`), e com menos de 6 s sobrando o pedido sai com fallback sem chamar o modelo (pior caso: 2 s de espera + o restante do orçamento, nunca mais que 10 s). Custo aceito: uma geração mais lenta que a espera pode se repetir em outra réplica, e só quando o lock expira ou a espera acaba. Cache e lock devem usar o **mesmo cliente ioredis** (o release só fica ordenado depois da escrita do cache numa única conexão). Redis fora do ar: sem lock (fail-open) e sem segunda leitura do cache. `regenerate` fica fora do single-flight e do lock; a negativa de cota do líder continua compartilhada com os seguidores da mesma réplica. |

## Escopo (2026-12-10)

O dono **recusou todos os cortes de escopo** sugeridos pela revisão de arquitetura: ficam os 6 diagramas do archify, a task 10.2 separada, Trivy e E2E no CI, o teste de sessão entre réplicas e os três revisores em **toda** task.
