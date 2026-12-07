# Instruções para agentes

Este repositório implementa um gerador simples de mensagens para cartões de presente. Consulte o `README.md` para os requisitos e `docs/ARCHITECTURE.md` para o contrato entre serviços.

## Organização

- `backend/`: API Node.js/TypeScript, integração com Gemini, validação e fallback.
- `web/`: aplicação Next.js App Router, cliente da API e interface.
- `docs/`: decisões de arquitetura e plano de commits.

## Regras de trabalho

- Mantenha o backend como serviço separado. A chave do Gemini deve existir apenas no ambiente do backend; nunca use `NEXT_PUBLIC_` para segredos.
- Preserve os contratos `POST /api/suggestions` e `GET /api/history` descritos na documentação. Se precisar alterá-los, atualize backend, web, testes e documentação no mesmo trabalho.
- Responda a falhas do provedor com mensagens de fallback seguras; não exponha respostas brutas, chaves, prompts ou rastros de erro ao navegador.
- Prefira soluções pequenas e legíveis. Não adicione infraestrutura, banco de dados ou autenticação sem necessidade demonstrada pelo desafio.
- Teste ao menos a validação e o fallback do backend e execute build/typecheck dos dois projetos antes de concluir.
- Não faça push nem abra PR. Os commits deste trabalho ficam locais, conforme a solicitação do usuário.

## Responsabilidades

- **Arquitetura:** manter contrato, diagrama, decisões e documentação coerentes.
- **Backend:** implementar API, chamada ao modelo, validação e fallback.
- **Frontend:** implementar formulário, cliente HTTP e estados de interface.
- **QA:** verificar testes, build e fluxo local, relatando limitações reproduzíveis.

O plano de commits está em `docs/COMMITS.md`.
