# MensagerIA

![Screenshot da aplicação](./assets/screenshot.png)

Sugestor de mensagens curtas para cartões de presente. A página Next.js recebe a ocasião e a relação com a pessoa presenteada; uma API Node.js separada solicita 2 ou 3 sugestões ao Gemini. Se a geração falhar, a API oferece mensagens locais seguras.

## Executar localmente

Requisitos: Node.js 20+ e npm. Use dois terminais na raiz do repositório.

**Terminal 1 — API**

```bash
cd backend
npm ci
cp .env.example .env
npm run dev
```

No PowerShell, use `Copy-Item .env.example .env` no lugar de `cp` se necessário. Crie uma chave no [Google AI Studio](https://aistudio.google.com/app/apikey) e preencha `GEMINI_API_KEY` em `backend/.env` para usar o modelo. Não coloque essa chave em `web/.env.local` nem em variáveis `NEXT_PUBLIC_`. Sem chave, a API continua funcional com `source: "fallback"`.

**Terminal 2 — aplicação**

```bash
cd web
npm ci
npm run dev
```

Abra **http://localhost:3000**. O fluxo inicial de Aniversário + Amigo(a) já está preenchido. A API escuta em **http://localhost:4000**. Para mudar o endereço da API, defina `NEXT_PUBLIC_API_BASE_URL` em `web/.env.local` antes de iniciar o Next.js. Se mudar a origem do frontend, ajuste `FRONTEND_ORIGIN` em `backend/.env` para a mesma origem. `PORT` e `GEMINI_MODEL` também são configuráveis no backend; o modelo padrão é `gemini-3.5-flash-lite`. Localmente, sem `DATABASE_URL`, o histórico fica em `backend/data/history.json`; na Vercel, configure PostgreSQL pela integração Neon.

## Contrato da API

`POST /api/suggestions`, com `Content-Type: application/json`:

```json
{"occasion":"Aniversário","relationship":"Amigo(a)"}
```

Resposta HTTP 200:

```json
{"suggestions":["Que este momento traga muita alegria e boas lembranças. Com carinho!","Desejo a você um dia especial, cheio de afeto e motivos para sorrir."],"source":"fallback"}
```

`suggestions` tem 2 ou 3 textos. `source` vale `llm` para geração aceita ou `fallback` para mensagens locais. Campos vazios, com caracteres de controle ou com mais de 60 caracteres recebem HTTP 400; JSON inválido ou muito grande também recebe 400. O backend responde 415 para outro tipo de conteúdo e 405 para outro método.

`GET /api/history` retorna `{ "history": [...] }` com até 30 mensagens individuais, da mais nova para a mais antiga. Cada registro contém `id`, `occasion`, `relationship`, `message`, `source` e `createdAt`. A gravação acontece no backend após cada resposta de sugestões, inclusive fallback.

```mermaid
flowchart LR
    U[Usuário] --> W[Next.js App Router]
    W -->|POST, URL configurável| B[API Node.js / Vercel Function]
    B -->|chave no servidor| O[Gemini]
    O --> B
    B -->|falha| F[Mensagens locais]
    F --> B
    B -->|suggestions + source| W
    B -->|grava e lê| H[(PostgreSQL / Neon)]
    W -->|GET /api/history| B
```

O navegador chama a API diretamente. O backend libera por CORS apenas a origem configurada em `FRONTEND_ORIGIN`; a chave do Gemini nunca é enviada ao navegador. Em Vercel, `backend/api/[...path].ts` expõe os endpoints como uma função Node e `backend/vercel.json` fixa a região `gru1` próxima ao banco Neon em São Paulo. A interface separa formulário, estado da requisição e cliente HTTP em `web/src/components`, `web/src/hooks` e `web/src/lib`.

## Falhas e decisões

- A API usa prazo de 8 segundos para o Gemini. Ausência de chave, timeout, erro de rede, HTTP não bem-sucedido ou resposta fora do formato esperado resultam em HTTP 200 com `source: "fallback"`. O cliente não recebe erros brutos do provedor. A interface identifica quando mostra sugestões locais.
- Erro de conexão entre navegador e backend é mostrado na página com opção de tentar novamente.
- O backend aplica limite básico de requisições em memória por IP e timeout de leitura (proteção simples para demo). Para produção, usar limite distribuído por usuário/IP na borda, monitorar custo e taxa de fallback, limitar tokens por resposta e adicionar cache com TTL para pares normalizados de ocasião e relação.
- O botão **Veja o que já escrevi** busca as últimas 30 mensagens individuais no histórico compartilhado do backend e o faz deslizar sobre as sugestões atuais. Localmente, o backend usa `backend/data/history.json`; em implantações, use `DATABASE_URL` para persistir as mensagens em PostgreSQL compartilhado. Na Vercel, a integração Neon fornece essa variável e a tabela `mensageria_history` é criada automaticamente na primeira leitura ou gravação. A aplicação exige `DATABASE_URL` na Vercel para não usar armazenamento temporário. Por padrão o histórico fica acessível a quem alcança a API; para proteger `GET /api/history`, defina `HISTORY_ACCESS_TOKEN` no backend e `NEXT_PUBLIC_HISTORY_TOKEN` no web. Para exposição pública real, usar autenticação/autorização por usuário. Evite dados pessoais sensíveis.

Mais detalhes estão em [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). O plano dos commits locais está em [docs/COMMITS.md](docs/COMMITS.md), e [AGENTS.md](AGENTS.md) registra as instruções dos papéis.

## Validação

```bash
cd backend
npm test
npm run build
```

```bash
cd web
npm run typecheck
npm run build
```

O teste do backend cobre a falha do provedor e a rejeição de entrada inválida. Para conferir o fluxo visual, inicie os dois serviços, abra `http://localhost:3000` e gere mensagens. Sem chave, essa verificação usa o fallback; uma chamada real ao Gemini depende de uma chave válida.

## Uso de IA na implementação

O trabalho foi realizado com assistência de agentes de IA nos papéis de arquitetura, backend, frontend e QA. O agente principal definiu o contrato entre serviços, consolidou a documentação, revisou a integração e organizou os commits locais. As decisões e limitações estão registradas acima para que a solução possa ser avaliada sem depender do histórico da conversa.
