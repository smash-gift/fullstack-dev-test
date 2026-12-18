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
- A function onCall "suggestMessages" recebe `{ occasion, relationship }`
  e, se vier, `language`. Sem `language`, o padrão é `"pt"`.
  Devolve `{ suggestions, source }` com exatamente 3 strings e
  `source` = `"llm"` ou `"fallback"`.
- `occasion` e `relationship` são obrigatórios e têm de ser ids da lista
  fixa. `language`, quando enviado, é `pt`, `en` ou `es`.
- Uma resposta do modelo só vale com 3 sugestões válidas: texto não vazio
  e no máximo 200 caracteres. Timeout de 8s, erro HTTP (incluindo 429 e
  5xx), chave ausente ou menos de 3 linhas válidas devolvem 3 mensagens
  de template fixo, `source` = `"fallback"`. Nunca devolve erro cru.
- Cache em memória de 1 hora, no máximo 100 entradas, só para respostas
  do LLM. Fallback não entra no cache.
- Limite de 20 chamadas por IP a cada 5 minutos. Acima disso a function
  responde `resource-exhausted` e não chama o modelo.
- Firestore: coleção "messages" com { uid, text, occasion, relationship,
  createdAt }. Cada usuário só lê, cria e apaga as PRÓPRIAS mensagens.

## Fora do escopo
Pagamento, deploy e catálogos de idioma além de pt, en e es.

## Pronto quando
- Fluxo Aniversário + Amigo funciona de ponta a ponta no emulador.
- 1 teste Vitest cobre o caminho de fallback.
- README explica como rodar, decisões e como usei IA.
