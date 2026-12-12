# Pendências de autorização

Itens que precisam da confirmação do usuário. O orquestrador anota aqui e **segue com o que não depende
deles**; revisamos juntos depois. (Pasta `docs/superpowers/` é interna: sai no filtro se o repositório for
publicado.)

Formato: `- [ ] AAAA-MM-DD · Task · o que precisa ser autorizado · por quê · o que fica bloqueado`

## Abertas

- [ ] 2026-12-10 · 1.3 · Preencher no `.env` (já criado) `GEMINI_API_KEY` e `GEMINI_MODEL` · as regras de permissão impedem o Claude de ler/escrever `.env` · só a demonstração com LLM real (sem chave, a API usa o fallback; testes usam Gemini mockado)
- [ ] 2026-12-10 · — · Gerar chave nova do Gemini e revogar a colada no chat · a chave ficou no histórico da conversa · nada
- [ ] 2026-12-10 · 13.2 · Escrever "How I used AI" no README · o plano pede que seja do dono · fica um marcador na 13.2

- [ ] 2026-12-10 · 1.4 · Instalar o gitleaks (`winget install Gitleaks.Gitleaks`) · o download do binário pelo Claude foi negado pelas permissões · scan e prova de defeito da 1.4
- [ ] 2026-12-10 · 12.3 · Publicar imagens por app (GHCR ou outro registry) e qualquer deploy real · ação externa · CD independente api/web (design #17)

## Resolvidas

- [x] 2026-12-10 · S2, S3 · Instalar Java 21 (`winget install EclipseAdoptium.Temurin.21.JDK`); hoje há Java 8 · emuladores do Firebase exigem Java 11+ · 2.1 em diante · resolvida em 2026-12-11 (Temurin 21.0.13 instalado)
- [x] 2026-12-10 · S2, S3, 6.x, S7 · Ligar o Docker Desktop · Redis (Testcontainers), compose, réplicas, imagem dos emuladores · 6.2, 6.3, 7.x, 10.1 · autorizada em 2026-12-11 (o Claude liga quando precisar)
- [x] 2026-12-11 · 2.2 · Acrescentar ao seu `.env` as linhas `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080` e `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` (ver `.env.example`) · o Claude não lê nem escreve o `.env`; com o projeto `demo-smash` o backend não sobe sem elas · `npm run dev` local · resolvida em 2026-12-11 (o Claude criou o `.env` a partir do `.env.example`, com autorização)
- [x] 2026-12-10 · 13.3 · Fork de `smash-gift/fullstack-dev-test` + PR · publicação externa · task 13.3 · autorizada em 2026-12-11: o Claude faz o fork e abre o PR sozinho ao chegar na 13.3 (usando o gh já autenticado); reconfirmada em 2026-12-12
