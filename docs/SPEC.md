# Spec — Smash Mensagens (mini projeto)

## Objetivo
Uma página onde a pessoa escolhe ocasião e relação e recebe 3 sugestões
curtas de mensagem para um gift card.

## Usuário e fluxo
1. Abre a página (sem login) e escolhe ocasião + relação.
2. Clica em "Sugerir" e vê as 3 mensagens (com loading e erro).
3. Se fizer login com Google, pode salvar uma mensagem e ver as suas salvas.

## Regras
- A chave do LLM NUNCA vai pro navegador: só a Cloud Function usa.
- A function onCall "suggestMessages" recebe { occasion, relationship }
  e devolve { suggestions: string[], source: "llm" | "fallback" }.
- Falha do LLM = timeout (8s), erro 429, erro 5xx ou resposta com menos
  de 2 sugestões. Nesses casos devolve mensagens de template fixo,
  source = "fallback". Nunca devolve erro cru pro cliente.
- Firestore: coleção "messages" com { uid, text, occasion, relationship,
  createdAt }. Cada usuário só lê, cria e apaga as PRÓPRIAS mensagens.

## Fora do escopo
Pagamento, i18n, deploy, cache, rate limit (vão para o README como
"como eu faria em produção").

## Pronto quando
- Fluxo Aniversário + Amigo funciona de ponta a ponta no emulador.
- 1 teste Vitest cobre o caminho de fallback.
- README explica como rodar, decisões e como usei IA.
