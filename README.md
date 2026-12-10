# Gerador de mensagens para cartão-presente

Aplicação full stack que gera **2 a 3 sugestões curtas de mensagem** para cartão-presente a partir de
uma **ocasião** e de um **relacionamento**.

- **Backend** (`backend/`): serviço Node.js/TypeScript independente que conversa com o Gemini.
- **Web** (`web/`): Next.js (App Router) + React + TypeScript.
- Quando o LLM falha, o backend responde com um **fallback determinístico** em vez de erro cru.

---

## 1. Arquitetura

```mermaid
flowchart TD
    subgraph web["Navegador"]
        client["app/page.tsx<br/>hooks/useSuggestions.ts<br/>lib/api.ts"]
    end

    subgraph next["Next.js · servidor"]
        route["Route Handler<br/>app/api/suggestions/route.ts"]
        proxy["lib/backend.ts<br/>server-only · API_BASE_URL"]
        route --> proxy
    end

    subgraph backend["Backend Express · serviço separado"]
        endpoint["POST /api/suggestions<br/>rate limit + validação (zod)"]
        service["SuggestionService"]
        cache[("Cache TTL 5 min")]
        llm["Cliente Gemini<br/>timeout 8s"]
        fallback["Fallback determinístico<br/>templates por ocasião"]
        endpoint --> service
        service -->|"cache hit"| cache
        service -->|"cache miss"| llm
        llm -.->|"429 / 5xx / timeout / saída inválida"| fallback
        service -.->|"200 + fallback: true"| fallback
    end

    gemini["Gemini API<br/>3.5 Flash Lite"]

    client -->|"POST /api/suggestions"| route
    proxy -->|"POST /api/suggestions"| endpoint
    llm -->|"prompt + responseSchema<br/>retorna JSON com 2-3 mensagens"| gemini

    classDef provider fill:#eef4ff,stroke:#4a6fa5,color:#1d2b3a
    classDef fallbackStyle fill:#fff4e8,stroke:#b4651a,color:#4a2a0a
    classDef cacheStyle fill:#eefaf1,stroke:#2f7d4a,color:#12351f
    class gemini provider
    class fallback fallbackStyle
    class cache cacheStyle
```

O diagrama é escrito em Mermaid e renderizado nativamente pelo GitHub.

O navegador **nunca** fala com o backend nem com o Gemini diretamente: chama apenas
`/api/suggestions` na própria aplicação Next.js, que repassa a requisição server-side.
Isso mantém a chave do provedor e a URL do backend fora do bundle do browser.

### Estrutura de pastas

```
backend/
  src/
    index.ts                    # bootstrap (config + injeção de dependências)
    app.ts                      # Express, CORS, JSON, /health, 404 e error handler
    config.ts                   # leitura de variáveis de ambiente
    routes/suggestions.ts       # contrato HTTP + validação (zod)
    services/
      llm.gemini.ts             # cliente Gemini via REST (fetch + timeout)
      llm.types.ts              # interface LlmClient (ponto de troca de provedor)
      prompt.ts                 # montagem do prompt
      output.ts                 # parse e validação da resposta do modelo
      fallback.ts               # templates usados quando o LLM falha
      suggestionService.ts      # orquestra cache → LLM → fallback
    lib/
      cache.ts                  # cache TTL em memória
      rateLimit.ts              # rate limit em memória por IP
      errors.ts                 # LlmError (tipos de falha)
      logger.ts                 # logs estruturados no servidor
  tests/
    suggestions.test.ts         # contrato HTTP, fallback, cache, rate limit
    gemini.test.ts              # mapeamento de falhas do provedor
    units.test.ts               # cache TTL e templates de fallback

web/
  app/
    page.tsx                    # página principal (Server Component)
    layout.tsx                  # metadata, idioma, viewport
    globals.css                 # estilos (CSS puro, mobile-first)
    api/suggestions/route.ts    # proxy server-side para o backend
  components/
    Suggester.tsx               # composição da tela (Client Component)
    SuggestionForm.tsx          # formulário (ocasião + relacionamento)
    SuggestionList.tsx          # lista de resultados + aviso de fallback
  hooks/useSuggestions.ts       # estado da requisição (idle/loading/success/error)
  lib/api.ts                    # cliente HTTP do browser
  lib/backend.ts                # cliente HTTP server-side (API_BASE_URL)
  lib/types.ts                  # tipos compartilhados do contrato
  tests/
    components.test.tsx         # formulário e lista de sugestões
    suggester.test.tsx          # fluxo loading → sucesso / erro / fallback
    api.test.ts                 # cliente HTTP do browser
    backend-client.test.ts      # cliente server-side + contrato 2-3
    e2e/
      main-flow.spec.ts         # fluxo real no navegador (Playwright)
      stub-backend.mjs          # backend falso, sem LLM
      ports.ts                  # portas dedicadas do E2E
  playwright.config.ts          # sobe app + stub e roda o E2E
```

---

## 2. Como rodar

Pré-requisitos: **Node.js 20+** e uma chave do **Google AI Studio** (Gemini).

### Backend

```bash
cd backend
npm install
cp .env.example .env        # Windows: Copy-Item .env.example .env
# edite .env e preencha GEMINI_API_KEY
npm run dev                 # http://localhost:3001
```

### Web

```bash
cd web
npm install
npm run dev                 # http://localhost:3000
```

Se o backend não estiver em `http://localhost:3001`:

```bash
cp .env.example .env.local  # Windows: Copy-Item .env.example .env.local
# edite API_BASE_URL e reinicie o dev server
```

Abra **http://localhost:3000**. O fluxo padrão (Aniversário + Amigo) funciona com um clique em
**Gerar sugestões**.

> O `web/.env.local` é opcional: existe um valor padrão (`http://localhost:3001`) no código.

### Variáveis de ambiente

**backend/.env**

| Variável | Padrão | Descrição |
|---|---|---|
| `PORT` | `3001` | Porta do serviço |
| `GEMINI_API_KEY` | — | Chave do Google AI Studio (**obrigatória** para respostas da IA) |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Modelo usado |
| `LLM_TIMEOUT_MS` | `8000` | Timeout de cada chamada ao LLM |
| `CORS_ORIGIN` | `http://localhost:3000` | Origem liberada (só relevante para chamada direta) |
| `RATE_LIMIT_MAX` | `10` | Máximo de requisições por janela, por IP |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Tamanho da janela do rate limit |
| `CACHE_TTL_MS` | `300000` | TTL do cache (0 desativa) |

**web/.env.local**

| Variável | Padrão | Descrição |
|---|---|---|
| `API_BASE_URL` | `http://localhost:3001` | URL do backend, usada apenas no servidor Next.js |

Nenhum `.env` é versionado; apenas os `.env.example` estão no repositório.

### Problemas comuns

| Sintoma | Causa provável | Ação |
|---|---|---|
| `EADDRINUSE` na porta 3000 | Outro processo usando a porta | `npm run dev -- -p 3010` (e ajuste `CORS_ORIGIN` se for chamar a API direto) |
| `Gemini returned HTTP 404` no log | Modelo indisponível para chaves novas | Troque `GEMINI_MODEL` para `gemini-3.5-flash-lite` |
| Toda resposta vem com `fallback: true` | `GEMINI_API_KEY` vazia/inválida ou cota esgotada | Confira o `.env` e o log `llm_failed_using_fallback` |
| `Gemini returned HTTP 429` | Cota gratuita por minuto/dia | Esperado: a API responde com fallback e a UI avisa |
| `502 BACKEND_UNAVAILABLE` na UI | Backend não está rodando | Suba `cd backend && npm run dev` |

Os logs do backend mostram o motivo exato de cada falha (tipo, status HTTP e chave de cache), sem
expor nada disso ao cliente.

---

## 3. Contrato da API

### `POST /api/suggestions`

**Requisição**

```json
{ "occasion": "birthday", "relationship": "friend" }
```

- `occasion` e `relationship`: strings obrigatórias, não vazias, até **80 caracteres**.
- Os valores são livres (aceita `"Casamento"`, `"colega de trabalho"`, etc.). A UI envia chaves
  curtas em inglês para os presets e texto livre quando o usuário escolhe "Outro".
- Campos desconhecidos são ignorados.

**Resposta de sucesso — `200`**

```json
{
  "suggestions": [
    "Parabéns! Que o seu dia seja repleto de alegria e momentos inesquecíveis.",
    "Feliz aniversário! Desejo que este novo ciclo traga muitas conquistas.",
    "Muitas felicidades! Que a vida continue te presenteando com bons momentos."
  ],
  "fallback": false
}
```

Sempre **2 ou 3** mensagens, sem duplicatas, cada uma com até 160 caracteres (limite pedido no
prompt) e 200 caracteres (limite aceito na validação).

**Resposta com fallback — `200` + `"fallback": true`**

Mesmo formato, com mensagens genéricas por ocasião. A UI usa a flag para avisar o usuário.

**Erros**

| Status | `error.code` | Quando |
|---|---|---|
| `400` | `INVALID_INPUT` | Campo ausente, vazio ou acima de 80 caracteres |
| `400` | `INVALID_JSON` | Corpo que não é JSON válido |
| `413` | `PAYLOAD_TOO_LARGE` | Corpo acima de 16 kb |
| `429` | `RATE_LIMITED` | Limite por IP excedido (inclui header `Retry-After`) |
| `404` | `NOT_FOUND` | Rota inexistente |
| `500` | `INTERNAL` | Falha inesperada (sem detalhes internos no corpo) |

As mensagens de `error.message` são técnicas (em inglês) porque fazem parte do contrato da API.
A tradução para o texto exibido ao usuário acontece no cliente do browser (`web/lib/api.ts`), que
mapeia `error.code` para pt-BR. Assim a API não precisa mudar quando a interface mudar.

```bash
curl -X POST http://localhost:3001/api/suggestions \
  -H "Content-Type: application/json" \
  -d "{\"occasion\":\"birthday\",\"relationship\":\"friend\"}"
```

### `GET /health`

```json
{ "status": "ok" }
```

---

## 4. Decisões e trade-offs

### Provedor e modelo

- **Google Gemini**, um único modelo: `gemini-3.5-flash-lite`.
- Motivos: tier gratuito do AI Studio (custo zero para o teste), boa latência e qualidade
  suficiente para textos de 1–2 frases, e suporte a saída JSON estruturada.
- `gemini-2.5-flash` foi descartado porque a API retorna **404 para chaves novas**
  ("no longer available to new users"). O `-lite` é a linha recomendada para texto curto e barato.
- O cliente fica atrás da interface `LlmClient` (`generateSuggestions`). Trocar de provedor
  significa implementar essa interface e mudar uma linha no `index.ts` — o resto do backend não muda.

### Chamada ao LLM

- REST direto com `fetch` (sem SDK): uma dependência menos, sem lock-in e fácil de substituir em teste.
- Prompt com regras explícitas: exatamente 3 sugestões, 1–2 frases, pt-BR, sem placeholders,
  sem mencionar IA. `temperature: 0.8` e `maxOutputTokens: 512` (limita custo e evita truncamento
  silencioso).
- `responseMimeType: application/json` + `responseSchema` reduzem saída fora do formato, mas a
  resposta **é validada de novo** no backend (`services/output.ts`): JSON válido, array de strings,
  2–3 itens, dedupe, tamanho máximo. O modelo nunca é a única garantia do contrato.
- O modelo eventualmente devolve acentos como entidades HTML (`Parab&#233;ns`). A saída passa por
  decodificação de entidades antes da validação; sem isso o texto chegaria literal na tela.
- Injeção de prompt: ocasião e relacionamento são limitados a 80 caracteres, normalizados em uma
  linha e declarados no prompt como **dados, não instruções**.
- Timeout de 8 s por chamada (`AbortSignal.timeout`), para a requisição não ficar pendurada.

### Erros e fallback

O que conta como falha:

- timeout, erro de rede/DNS, `429`, `5xx` do Gemini;
- `4xx` que indique chave inválida ou modelo indisponível;
- resposta sem texto, JSON inválido, menos de 2 mensagens utilizáveis.

Comportamento:

- o backend **loga** o tipo da falha (`timeout`, `rate_limited`, `provider_error`,
  `invalid_output`, `network`) com o status HTTP;
- responde **`200` com `fallback: true`** e 2–3 mensagens de template;
- **nunca** devolve stack trace, mensagem do provedor ou o corpo cru do erro;
- a UI mostra um aviso explícito de que aquelas sugestões são genéricas.

Por que `200` e não `5xx`: o objetivo do produto é o usuário sair com uma mensagem utilizável. Um
`5xx` deixaria a tela vazia mesmo existindo uma resposta segura. A flag `fallback` mantém a
transparência sobre a origem do texto.

O fallback usa **somente a ocasião** (aniversário, casamento, agradecimento, genérico). É
proposital: evita inventar nomes ou suposições sobre o relacionamento e mantém o texto previsível
e testável.

### Rate limiting

- **Implementado**: janela fixa de **10 requisições por minuto por IP** (configurável).
- Excedeu: `429` com `RATE_LIMITED` e header `Retry-After` em segundos.
- É **em memória**, por processo. Em produção com mais de uma instância isso não funciona — o
  caminho natural seria Redis ou o rate limit do API gateway. O limite também é por IP, o que
  penaliza usuários atrás de NAT; um limite por usuário exigiria autenticação, que está fora do escopo.
- O limite vale para **toda requisição `POST`** ao endpoint, inclusive as que falham na validação,
  porque o middleware roda antes do zod.

### Custo e cache

- **Cache implementado**: em memória, TTL de 5 minutos, chave `ocasião|relacionamento`
  normalizada (sem acento, minúscula, espaços colapsados), limite de 200 entradas, sem cachear
  respostas de fallback.
- Por que: o mesmo par ocasião/relacionamento é repetido com frequência; cachear reduz chamadas
  pagas e latência sem mudar o contrato. A flag `fallback` continua correta porque só o caminho
  de sucesso é cacheado.
- Limitação: cache por processo. Em produção, um Redis (ou cache de CDN no Route Handler) daria
  acerto entre instâncias e sobreviveria a deploy.
- Outras alavancas de custo em produção: modelo `lite`, `temperature` baixa,
  `maxOutputTokens` curto, limite de entrada, rate limit por usuário, métricas de tokens e
  orçamento/alerta no provedor. Não implementei métricas nem orçamento — estão fora do escopo do teste.

### Transporte web → backend

- O browser chama apenas o **Route Handler** do Next.js (`/api/suggestions`), que repassa ao backend.
- Vantagens: a URL do backend fica no servidor (`API_BASE_URL`), não há CORS no caminho principal e
  o tratamento de erro do backend é traduzido em um único formato para a UI.
- Trade-off: uma camada extra de rede e um timeout adicional (15 s no proxy contra 8 s no LLM).
- A chamada direta do browser (com `NEXT_PUBLIC_*` + CORS) também funcionaria; o CORS do backend já
  está configurado, mas não é usada pela aplicação.

### Por que não Firebase?

O enunciado cita Firebase (Firestore, Cloud Functions, Auth) como stack da empresa, mas esta
feature **não persiste dados nem exige autenticação**. Um serviço Node/Express separado é
explicitamente permitido pelo enunciado e mantém o setup local simples — Cloud Functions exigiria
emulador e projeto no plano Blaze, sem benefício para o escopo. Em produção, o mesmo handler cabe
em uma Cloud Function sem mudar o contrato (o Express app é isolado em `createApp`).

### Frontend

- CSS puro em vez de Tailwind/shadcn: menos dependências para um teste de 4–6 h; a estrutura de
  componentes permite trocar a camada visual sem tocar em estado ou cliente de API.
- Separação: `page.tsx` (Server Component) → `Suggester` (Client Component) → hook de estado →
  `lib/api.ts`. Nenhum `fetch` dentro de componente.
- Estados: `idle` (instrução inicial), `loading` (botão desabilitado + texto), `success`
  (lista) e `error` (mensagem clara, com `role="alert"`). O aviso de fallback tem `role="status"`.
- Cancelamento lógico: cada envio incrementa um `requestId` e respostas antigas são descartadas.
- Mobile: layout de coluna única, `min-height: 44px` em campos e botões, `viewport` explícito.
  Coberto por teste E2E em 375 px (sem overflow horizontal).

### O que ficou fora (de propósito)

Autenticação, banco de dados, histórico de sugestões, streaming, escolha de tom/idioma, cópia
para a área de transferência e deploy. Nada disso é pedido no enunciado e cada item adicionaria
superfície de erro sem melhorar a avaliação do fluxo principal.

---

## 5. Testes

```bash
cd backend && npm test        # 28 testes
cd web && npm test            # 21 testes de componente/unidade
cd web && npm run test:e2e    # 5 testes no navegador (Playwright)
```

Para rodar o E2E pela primeira vez é preciso baixar o navegador do Playwright uma única vez:

```bash
cd web && npx playwright install chromium
```

Backend (`tests/suggestions.test.ts`, `tests/gemini.test.ts`, `tests/units.test.ts`):

- caminho feliz (3 sugestões, `fallback: false`);
- **falha do LLM → 200 + `fallback: true`**, sem vazar status, mensagem do provedor ou stack;
- timeout → fallback;
- entrada inválida → `400` com envelope;
- JSON inválido → `400 INVALID_JSON`;
- corpo acima de 16 kb → `413 PAYLOAD_TOO_LARGE`;
- cache evita segunda chamada ao LLM;
- rate limit → `429` + `Retry-After`;
- cliente Gemini: parse do caminho feliz, `429` → `rate_limited`, `5xx` → `provider_error`,
  `TimeoutError` → `timeout`, falha de rede → `network`, saída fora do formato → `invalid_output`
  e chave ausente → `not_configured`;
- cache: TTL, expiração, tamanho máximo e desativação;
- fallback: classificação de ocasião sem acento/caixa e cópia segura do template;
- `parseSuggestions`: dedupe/limite de 3, menos de 2 itens, JSON inválido, decodificação de
  entidades HTML e entidade numérica inválida sem quebrar.

O cliente LLM e o `fetch` são injetáveis, então nenhum teste faz chamada de rede real.

Frontend (`tests/components.test.tsx`, `tests/suggester.test.tsx`, `tests/api.test.ts`,
`tests/backend-client.test.ts`):

- o formulário envia `{ occasion: "birthday", relationship: "friend" }` no fluxo padrão;
- "Outro" sem texto mostra erro e não envia; com texto, envia o valor digitado;
- a lista exibe o aviso quando `fallback` é `true` e não exibe em resposta normal;
- fluxo completo: loading com botão desabilitado → lista de resultados;
- aviso de fallback, mensagem de erro e recuperação após erro;
- cliente HTTP do browser: sucesso, tradução de `429` para pt-BR, código desconhecido → mensagem
  genérica, falha de rede, timeout e resposta `200` com formato inesperado;
- cliente server-side: sucesso, corte de resposta com mais de 3 mensagens, rejeição de resposta com
  menos de 2, repasse do `Retry-After`, timeout e backend indisponível.

E2E (Playwright, `tests/e2e/main-flow.spec.ts`):

- roda o Chromium headless contra o **build de produção** do Next.js;
- usa um **backend falso** (`tests/e2e/stub-backend.mjs`): sem Gemini, sem cota e sem depender
  de internet; o modo do stub (`success`/`fallback`/`error`) é trocado via endpoint de controle;
- portas dedicadas **3210** (app) e **3211** (stub), para não conflitar com o dev nem com outros
  serviços da máquina; o `playwright.config.ts` sobe os dois automaticamente
  (`npm run build && next start`);
- cenários: sucesso (loading + 3 itens + valores padrão do formulário), fallback (aviso),
  erro (mensagem clara e formulário utilizável), ocasião digitada em "Outro" e mobile 375 px sem
  overflow horizontal.

A validação com o **Gemini real** (chave de verdade, resposta de ponta a ponta) foi feita
manualmente e está registrada na seção de decisões; o E2E automatizado é determinístico de
propósito, para poder rodar em CI sem custo nem flakiness.

---

## 6. Uso de IA neste teste (transparência)

- **Ferramenta escolhida**: OpenCode (agente de código) rodando localmente, com o modelo DeepSeek
  V4.1 Flash, usado como par de programação durante todo o teste.
- **Como conduzi**: defini o escopo a partir do enunciado e a ordem da implementação em fases
  (contrato → integração com o LLM → fallback → frontend → testes → documentação), revisando o
  resultado de cada etapa e pedindo correções quando algo não atendia ao requisito.
- **O que a IA produziu**: a estrutura dos dois projetos, os componentes React, o prompt, a
  validação da saída, os testes automatizados e a primeira versão deste README.
- **Decisões que tomei**:
  - usar um agente de IA como ferramenta principal do desenvolvimento, revisando todo o código;
  - provedor e modelo: Gemini 3.5 Flash Lite, após o 2.5 retornar 404 para chaves novas;
  - desenhar a arquitetura em **Mermaid**, mantida no README e renderizada nativamente pelo GitHub;
  - backend em Express em vez de Firebase, já que a feature não persiste dados nem usa autenticação;
  - contrato com `200` + `fallback: true` em vez de `5xx`, para o usuário nunca sair sem mensagem;
  - transporte via Route Handler do Next, mantendo URL do backend e chave fora do browser;
  - limite de 10 req/min por IP e cache em memória com TTL de 5 min;
  - API com mensagens técnicas em inglês e tradução para pt-BR na interface;
  - escopo fechado no enunciado: sem auth, banco, histórico, streaming ou deploy.
- **O que eu validei**: revisei o código e a documentação, rodei o projeto e as três suítes
  (28 testes de backend, 21 de frontend e 5 E2E), além da chamada real ao Gemini e do fallback
  com chave inválida.
- **Erros encontrados durante a validação** (todos com teste de regressão): modelo indisponível,
  acentos retornando como entidades HTML (`&#233;`), timeout no browser reportado como "sem
  conexão" e falta de checagem de 2-3 mensagens no proxy.
- Nenhum trecho foi copiado de outro projeto; a implementação foi escrita para este repositório.

---

## 7. Limitações conhecidas

- Rate limit e cache são **em memória** (single instance).
- Sem autenticação: qualquer cliente pode chamar o backend se ele estiver exposto.
- Sem métricas, tracing ou orçamento automático.
- A chave do Gemini é gratuita e tem cota diária; ao esgotar, a aplicação passa a responder
  `fallback: true` (comportamento esperado).

---

## 8. Checklist de aderência ao enunciado

| Exigência | Onde está |
|---|---|
| Backend como serviço separado (Node/TS) | `backend/` (Express + TypeScript) |
| Contrato de entrada (`occasion`, `relationship`) → 2–3 mensagens | seção 3 + `routes/suggestions.ts` |
| Um provedor LLM, chave fora do browser | `services/llm.gemini.ts`; verificado nos bundles |
| Falha do LLM → fallback seguro, sem erro cru | `services/fallback.ts` + `suggestionService.ts` |
| README: o que é falha, resposta e por quê | seção 4 (Erros e fallback) |
| Rate limit (opcional) documentado | seção 4 (Rate limiting) |
| README: custo em produção e cache implementado ou não | seção 4 (Custo e cache) |
| Página única com App Router | `web/app/page.tsx` + `layout.tsx` |
| Escolher **ou** digitar ocasião e relacionamento | `components/SuggestionForm.tsx` |
| Estados de loading, sucesso e erro | `components/Suggester.tsx` + `hooks/useSuggestions.ts` |
| Feedback claro também no fallback | `components/SuggestionList.tsx` |
| Usável em viewport mobile | CSS mobile-first + teste E2E em 375 px |
| Base URL configurável + explicação do transporte | `API_BASE_URL` + seção 4 |
| UI, cliente de API e estado separados | `components/` · `lib/api.ts` · `hooks/` |
| README: execução, arquitetura, decisões, IA | seções 1, 2, 4 e 6 |
| Teste de fallback no backend | `backend/tests/suggestions.test.ts` |
| Testes de frontend (componente e/ou E2E) | `web/tests/` (21 unidade/componente + 5 E2E) |
| Sem deploy (rodar local é suficiente) | instruções na seção 2 |
