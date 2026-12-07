# Arquitetura

## Escopo

Uma página recebe a ocasião e o vínculo com a pessoa presenteada. Um serviço Node.js separado pede ao Gemini duas ou três mensagens curtas para um cartão. Caso a geração falhe, a API devolve sugestões locais seguras. O navegador guarda localmente as últimas gerações; não há banco, login nem implantação neste teste.

```mermaid
flowchart LR
    U[Usuário] --> W[Next.js App Router<br/>web]
    W -->|POST /api/suggestions| B[Node.js/TypeScript<br/>backend]
    B -->|chave somente no servidor| O[Gemini]
    O -->|2–3 sugestões| B
    B -->|falha do provedor| F[Fallback local]
    F --> B
    B -->|suggestions + source| W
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

## Fronteiras e fluxo

1. O componente de formulário guarda os campos e o estado de carregamento/erro. Um cliente HTTP próprio faz a chamada; a URL vem de `NEXT_PUBLIC_API_BASE_URL` (padrão `http://localhost:4000`).
2. O backend valida as duas entradas, constrói um pedido restrito a mensagens curtas e chama um único modelo do Gemini com prazo máximo.
3. O backend verifica a resposta antes de enviá-la. Timeout, erro HTTP do provedor ou saída inválida acionam o fallback. O navegador recebe apenas o contrato público.
4. A interface mostra as mensagens e identifica quando elas vieram do fallback. Cada resposta bem-sucedida entra no histórico local, acessível no rodapé do cartão. Erros de rede ou validação exibem feedback legível e permitem tentar novamente.

## Decisões e limites

- **Chamada direta do navegador:** atende ao requisito com poucos componentes. O backend precisa permitir a origem local da aplicação via CORS. A chave do Gemini permanece exclusivamente no processo do backend.
- **Fallback determinístico:** mantém a função principal disponível em desenvolvimento sem chave e durante indisponibilidade do modelo; as sugestões podem ser menos personalizadas.
- **Histórico local, sem cache ou banco:** as últimas 20 gerações ficam no `localStorage` do navegador, sem sincronização entre dispositivos. Esse armazenamento serve apenas para consulta do usuário e não evita chamadas ao modelo. Em produção, um cache com TTL para combinações normalizadas de ocasião/vínculo reduziria chamadas repetidas. Limites de tokens e um modelo econômico controlariam custo.
- **Sem rate limiting neste protótipo:** em produção, aplicar limite por usuário/IP na borda e observar custo, latência e taxa de fallback. Autenticação e proteção contra abuso seriam necessárias antes de expor a API publicamente.
- **Privacidade:** os campos são enviados ao provedor para geração e ficam, junto às sugestões, no histórico deste navegador. Não incluir dados pessoais sensíveis e não registrar conteúdo dos prompts no servidor por padrão.

O `README.md` contém os comandos de execução e os detalhes efetivos da implementação.
