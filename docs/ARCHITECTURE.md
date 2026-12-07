# Arquitetura

## Escopo

Uma página recebe a ocasião e o vínculo com a pessoa presenteada. Um serviço Node.js separado pede ao Gemini duas ou três mensagens curtas para um cartão. Caso a geração falhe, a API devolve sugestões locais seguras. Localmente, o backend pode guardar as últimas mensagens em arquivo; em implantação, usa PostgreSQL compartilhado por meio de `DATABASE_URL`.

```mermaid
flowchart LR
    U[Usuário] --> W[Next.js App Router<br/>web]
    W -->|POST /api/suggestions| B[Node.js/TypeScript<br/>Vercel Function]
    B -->|chave somente no servidor| O[Gemini]
    O -->|2–3 sugestões| B
    B -->|falha do provedor| F[Fallback local]
    F --> B
    B -->|suggestions + source| W
    B -->|grava e lê| H[(PostgreSQL / Neon)]
    W -->|GET /api/history| B
```

## Contrato HTTP

`POST /api/suggestions` com `Content-Type: application/json`:

```json
{"occasion":"birthday","relationship":"friend"}
```

Resposta bem-sucedida, inclusive quando o modelo falha:

```json
{"suggestions":["Que seu aniversário seja cheio de bons momentos!","Desejo a você um novo ciclo de alegria e descobertas!"],"source":"llm"}
```

`source` vale `llm` quando a saída foi aceita ou `fallback` quando a API usou textos locais. `suggestions` contém duas ou três mensagens curtas. Entradas vazias ou fora dos limites definidos no backend recebem `400` com uma mensagem de validação. Falhas do Gemini não propagam detalhes internos ao cliente.

`GET /api/history` retorna `{ "history": [...] }` com até 30 mensagens individuais, em ordem decrescente de criação. Cada registro contém uma mensagem, ocasião, relação, origem e data. A resposta não é armazenada em cache pelo navegador.

## Fronteiras e fluxo

1. O componente de formulário guarda os campos e o estado de carregamento/erro. Um cliente HTTP próprio faz a chamada; a URL vem de `NEXT_PUBLIC_API_BASE_URL` (padrão `http://localhost:4000`).
2. O backend valida as duas entradas, constrói um pedido restrito a mensagens curtas e chama um único modelo do Gemini com prazo máximo.
3. O backend verifica a resposta antes de enviá-la. Timeout, erro HTTP do provedor ou saída inválida acionam o fallback. O navegador recebe apenas o contrato público.
4. A interface mostra as mensagens e identifica quando elas vieram do fallback. O backend salva cada geração e expõe `GET /api/history`; o botão no rodapé do cartão carrega esse histórico. Erros de rede ou validação exibem feedback legível e permitem tentar novamente.

## Decisões e limites

- **Chamada direta do navegador:** atende ao requisito com poucos componentes. O backend precisa permitir a origem local da aplicação via CORS. A chave do Gemini permanece exclusivamente no processo do backend.
- **Fallback determinístico:** mantém a função principal disponível em desenvolvimento sem chave e durante indisponibilidade do modelo; as sugestões podem ser menos personalizadas.
- **Histórico compartilhado:** as últimas 30 mensagens individuais são armazenadas em PostgreSQL quando `DATABASE_URL` está configurada. Na Vercel, a integração Neon fornece essa variável e a tabela `mensageria_history` é criada automaticamente. Sem a variável, o backend local usa `backend/data/history.json`, útil para desenvolvimento em uma única máquina. O histórico não evita chamadas ao modelo; em produção, um cache com TTL para combinações normalizadas de ocasião/vínculo reduziria chamadas repetidas.
- **Implantação do backend na Vercel:** `backend/api/[...path].ts` encaminha as requisições HTTP para os mesmos handlers usados no servidor local. `backend/vercel.json` executa a função em `gru1`, perto do banco Neon em São Paulo.
- **Limite básico de abuso:** o backend aplica rate limit simples em memória por IP, timeout de leitura de requisição e validação de payload. Em produção, usar limite distribuído por usuário/IP na borda e observar custo, latência e taxa de fallback.
- **Privacidade:** ocasião, relação e sugestões ficam no histórico compartilhado do backend. Por padrão o histórico fica acessível a quem alcança a API; `HISTORY_ACCESS_TOKEN` pode exigir Bearer token no `GET /api/history` (o web usa `NEXT_PUBLIC_HISTORY_TOKEN` quando configurado). Não incluir dados pessoais sensíveis. Autenticação completa e controle de acesso por usuário continuam necessários antes de uma exposição pública.

O `README.md` contém os comandos de execução e os detalhes efetivos da implementação.
