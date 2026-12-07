# MensagerIA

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

Abra **http://localhost:3000**. O fluxo inicial de Aniversário + Amigo(a) já está preenchido. A API escuta em **http://localhost:4000**. Para mudar o endereço da API, defina `NEXT_PUBLIC_API_BASE_URL` em `web/.env.local` antes de iniciar o Next.js. Se mudar a origem do frontend, ajuste `FRONTEND_ORIGIN` em `backend/.env` para a mesma origem. `PORT` e `GEMINI_MODEL` também são configuráveis no backend; o modelo padrão é `gemini-3.5-flash-lite`.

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

```mermaid
flowchart LR
    U[Usuário] --> W[Next.js App Router]
    W -->|POST, URL configurável| B[API Node.js]
    B -->|chave no servidor| O[Gemini]
    O --> B
    B -->|falha| F[Mensagens locais]
    F --> B
    B -->|suggestions + source| W
```

O navegador chama a API diretamente. O backend libera por CORS apenas a origem configurada em `FRONTEND_ORIGIN`; a chave do Gemini nunca é enviada ao navegador. A interface separa formulário, estado da requisição e cliente HTTP em `web/src/components`, `web/src/hooks` e `web/src/lib`.

## Falhas e decisões

- A API usa prazo de 8 segundos para o Gemini. Ausência de chave, timeout, erro de rede, HTTP não bem-sucedido ou resposta fora do formato esperado resultam em HTTP 200 com `source: "fallback"`. O cliente não recebe erros brutos do provedor. A interface identifica quando mostra sugestões locais.
- Erro de conexão entre navegador e backend é mostrado na página com opção de tentar novamente.
- Não há rate limiting nem cache neste teste. Para produção, aplicar limite por usuário/IP na borda, monitorar custo e taxa de fallback, limitar tokens por resposta e adicionar cache com TTL para pares normalizados de ocasião e relação. O modelo único e as mensagens curtas reduzem o custo desta demonstração.
- O botão **Veja o que já escrevi** faz o histórico deslizar sobre as sugestões atuais. As últimas 20 gerações ficam salvas apenas no `localStorage` deste navegador. Cada registro guarda ocasião, relação, data e sugestões, inclusive as de fallback. O backend não armazena esses dados e não exige autenticação. Antes de expor a API publicamente, seriam necessárias medidas contra abuso. Os campos são enviados ao provedor somente para gerar a resposta; evite dados pessoais sensíveis.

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
