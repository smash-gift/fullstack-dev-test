# Plano de commits locais

Sequência pequena e revisável para este desafio. Cada etapa depende da anterior; todos os commits permanecem na branch local, sem push ou PR.

```mermaid
flowchart LR
    A[1. docs: arquitetura e instruções] --> B[2. feat: API e fallback]
    B --> C[3. feat: interface Next.js]
    C --> D[4. test/docs: integração e validação]
```

| Ordem | Escopo | Evidência esperada |
| --- | --- | --- |
| 1 | `AGENTS.md`, `docs/` | Contrato e responsabilidades claros. |
| 2 | `backend/` | API responde com 2–3 mensagens; teste cobre falha do provedor de IA. |
| 3 | `web/` | Formulário responsivo exibe carregamento, resultado, fallback e erro. |
| 4 | `README.md` e ajustes de integração | Instruções reproduzíveis; testes e builds concluídos. |

Se um ajuste posterior tocar mais de uma camada, faça um commit único para preservar o contrato funcional.
