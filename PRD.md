# PRD — App de Match de Fantasias para Casais (MVP)

> Documento-base para o OpenCode. Siga este arquivo como fonte de verdade. Em caso de dúvida, pergunte antes de implementar. O conteúdo das cartas NÃO faz parte deste PRD: ele vem de um arquivo seed separado (`seed/cards.seed.json`) e este documento define apenas a estrutura.

---

## 1. Visão

Um PWA em português do Brasil para casais adultos descobrirem, em privado, fantasias e desejos em comum, sem que ninguém precise se expor primeiro. Cada pessoa responde um catálogo de cartas no próprio celular. O app só revela o que é compatível entre os dois. Nicho: exibicionismo, hotwife, cuckold e afins, sempre entre adultos que consentem.

O app é uma ferramenta de conversa e consentimento, não de conteúdo explícito.

## 2. Objetivos do MVP

1. Pareamento seguro de duas contas por convite.
2. Catálogo de cartas respondido de forma privada e assimétrica.
3. Cálculo de match no servidor, sem vazar respostas individuais.
4. Tela de matches com papéis, intensidades e realidade de cada pessoa.
5. Construtor de acordo do casal após o match.
6. Privacidade forte e conformidade básica com a LGPD.

## 3. Fora do escopo (MVP)

Upload de fotos ou vídeos, chat, perfil público, busca por outras pessoas, grupos com mais de dois adultos, jogos extras, pagamentos dentro do app, notificações push com conteúdo, app nativo em loja.

## 4. Princípios de produto (invariantes)

1. **Quem passou nunca é exposto.** Ninguém recebe aviso de rejeição.
2. **Só a interseção sai do servidor.** Nenhuma resposta individual do par aparece em API, log, evento ou tela.
3. **Subir exige os dois; pausar ou encerrar exige só um.**
4. **Match não é consentimento de terceiros.** Terceiros não estão no app. Isso aparece como aviso fixo.
5. **Linguagem neutra de gênero** em todo o app.
6. **Tom sugestivo e respeitoso, nunca explícito.**
7. **Apenas adultos (18+).**

## 5. Personas

- **Pessoa A (criadora):** cria o espaço do casal e convida o par.
- **Pessoa B (convidada):** entra com o código e aceita os termos.
Ambas têm contas independentes. Nunca se compartilha login ou PIN.

## 6. Stack

| Camada | Escolha |
|---|---|
| Linguagem | TypeScript (strict) |
| Framework | Next.js (App Router) |
| Banco | PostgreSQL |
| ORM | Prisma |
| Estilo | Tailwind CSS |
| Validação | Zod |
| Testes | Vitest (unidade e integração) + Playwright (fluxo principal) |
| PWA | manifest + service worker (sem cache de dados sensíveis) |
| Deploy | Docker + docker-compose, para Coolify |

## 7. Arquitetura

- Monólito Next.js (App Router). Route handlers finos; a lógica vive em `src/server/controllers`.
- Regras de domínio puras em `src/lib` (`cards.ts`, `match-rules.ts`, `agreement.ts`), sem dependência de framework, testadas em unidade.
- Acesso a dados com Prisma nos controllers e módulos de servidor. **Não existe camada `src/data` nesta versão** (decisão de escopo, item 11).
- Autorização por casal centralizada em `requireActiveCouple`; sessão/PIN em `requireAuth`.
- Criptografia em `src/server/crypto.ts`: AES-256-GCM para respostas e acordos; Argon2id para PIN.
- Liberação por categoria em `src/server/reveal.ts` (`CategoryReveal` + backfill na leitura).

### Estrutura real de pastas

```
prisma/
  schema.prisma
  migrations/
  seed.ts
seed/cards.seed.json
src/
  app/                    # (auth), (app), api/, legal/, offline/
  server/
    auth.ts audit.ts crypto.ts match.ts reveal.ts serializers.ts
    controllers/          # auth, couple, cards, matches, agreements, progress, account, push
    db.ts env.ts errors.ts
  lib/                    # cards, match-rules, agreement, api-types
  components/             # UI
tests/
  unit/
  integration/
  e2e/                    # Playwright
Dockerfile
docker-compose.yml        # local, com Postgres
docker-compose.prod.yml   # produção, Postgres externo
.env.example
```

## 8. Modelo de dados

Nome do PRD → nome real no código, quando diferente: **Answer → `Response`**, **matchCardId → `Agreement.cardId`** (nullable; `null` = acordo geral do casal).

**User**
- `email` (único), `pinHash` (Argon2id), `ageConfirmedAt`, `termsAcceptedAt`, `coupleId` (nullable), `failedPinAttempts`, `lockedUntil`. Hard delete (sem `deletedAt`).

**Couple**
- `status`: `PENDING` | `ACTIVE` | `PAUSED` | `ENDED`.

**Invite**
- `coupleId`, `createdByUserId`, `codeHash`, `codeLast4` (só para exibição), `expiresAt` (48h), `usedAt`, `usedByUserId`, `revokedAt`.

**Card** (somente leitura, carregada do seed)
- `id` (slug estável), `category` (lista canônica), `title`, `text`, `roles` (`String[]`, vazio = simétrica), `order`, `active`.

**Response** (Answer)
- `userId`, `coupleId`, `cardId`, `payloadEnc`, `keyVersion`, `updatedAt`.
- Único por (`userId`, `cardId`).
- `payload` descriptografado: `{ decision, intensity, role, reality }`.

**Match**
- `coupleId`, `cardId`; único por par. É só um marcador: os detalhes são derivados das respostas na leitura e só são expostos se a categoria estiver revelada.

**CategoryReveal**
- `coupleId`, `category`, `revealedAt`; único por casal/categoria. Uma vez criado, nunca é apagado por mudança de resposta.

**Agreement**
- `coupleId`, `cardId` (nullable = geral), `scopeKey`, `contentEnc`, `keyVersion`.
- `status`: `DRAFT` | `CONFIRMED` | `PAUSED` | `ENDED`.
- `confirmedByAUserId`/`confirmedAAt` e `confirmedByBUserId`/`confirmedBAt`.
- `pausedAt`/`pausedByUserId`, `endedAt`/`endedByUserId`.
- Conteúdo cifrado: limites, regras, proteção/saúde, palavra e gesto de parada, cuidado do depois.

**AuditEvent**
- `userId` (nullable), `type`, `createdAt`. Sem `cardId`, decisão, papel ou IP. Retenção de 90 dias.

### Enums do payload de resposta

Os nomes internos foram mantidos (decisão 7). Mapeamento com o vocabulário original:

| PRD | Código |
|---|---|
| `YES` / `MAYBE` / `PASS` | `WANT` / `MAYBE` / `PASS` |
| `WOULD` / `WANT` / `WANT_A_LOT` | `OPEN` / `YES` / `VERY` |
| `FANTASY_ONLY` / `MAYBE_LATER` / `FOR_REAL` | `FANTASY` / `MAYBE_FUTURE` / `REAL` |
| `ANY` | `EITHER` |


## 9. Regras de negócio

### 9.1 Conta e acesso
- Login por e-mail + PIN de 6 dígitos; link mágico é usado apenas para redefinir o PIN.
- PIN com **Argon2id** (OWASP: m=19 MiB, t=2, p=1). Hashes antigos scrypt continuam válidos e são regravados em Argon2id no próximo login.
- PIN para abrir o app e após 12h de sessão. Backoff progressivo: 3ª falha → 1 min, 4ª → 5 min, 5ª → 15 min, 6ª+ → 1 h.
- Confirmação explícita de 18+ no cadastro **e** no aceite do convite. Termos e política são aceitos no cadastro e registrados em `termsAcceptedAt`.

### 9.2 Convite e casal
- Código de 16 caracteres (alfabeto sem ambiguidade), guardado como hash. Validade de 48h, uso único e regenerável (invalida o anterior). Rate limit na geração.
- O casal nasce `PENDING` e vira `ACTIVE` quando a segunda pessoa entra. Um casal ativo tem exatamente duas pessoas.

### 9.3 Resposta
- Responder é idempotente: reenviar atualiza a resposta.
- A resposta da API de `PUT` é **idêntica independentemente do estado do par**; não há `matchActive` nem qualquer sinal derivado do par.
- Mudar para `PASS` remove qualquer match existente em silêncio.

### 9.4 Match (função pura em `src/lib/match-rules.ts`)
Há match quando, para a mesma carta:
1. As duas respostas existem e ambas têm `decision` em `{WANT, MAYBE}`.
2. **Papéis** (se a carta tem papéis): as escolhas são diferentes, ou pelo menos uma é `EITHER`. Se as duas escolheram o mesmo papel específico, não há match. Cartas sem papéis são simétricas.
3. **Realidade** compatível:
   - `FANTASY` combina com `FANTASY` e `MAYBE_FUTURE`.
   - `REAL` combina com `REAL` e `MAYBE_FUTURE`.
   - `MAYBE_FUTURE` combina com qualquer valor.
4. O resultado expõe apenas: carta, papel resolvido de cada um, **intensidade de cada um** e **realidade de cada um**. Nunca expõe `decision` nem histórico.

### 9.5 Liberação de matches
Para reduzir sondagem, o match é gravado no servidor mas **só é exposto pela API quando os dois concluíram a categoria**.

- “Concluir a categoria” = ter respondido todas as cartas **ativas** dela. `PASS` conta.
- A revelação é materializada em `CategoryReveal` (casal + categoria + `revealedAt`) e calculada/backfilled na leitura.
- Depois de revelada, a categoria **fica travada para promoções**:
  - só é permitido mudar a resposta para `PASS` (o que apaga o match em silêncio);
  - mudar de `PASS` para `WANT`/`MAYBE` é bloqueado;
  - editar papel, realidade ou intensidade mantendo a decisão aberta também é bloqueado;
  - apagar a resposta é bloqueado (use `PASS`).
- Uma categoria revelada **nunca volta a ficar oculta**, mesmo que não haja matches.
- Push sai uma única vez, na revelação da categoria, com texto neutro.

### 9.6 Após o match
- Tela da carta com papéis, intensidade e realidade de cada pessoa.
- Aviso fixo: "Match mostra desejo em comum. Terceiros não estão no app, e o consentimento deles é combinado fora dele."
- **Construtor de acordo:** limites, regras, proteção e saúde, sinal e palavra de parada, conversa sobre o depois.
  - O conteúdo é cifrado (`contentEnc`).
  - O acordo nasce `DRAFT` e vira `CONFIRMED` quando **os dois** confirmam a versão atual.
  - Editar o texto volta para `DRAFT` e limpa as confirmações.
  - Qualquer um pode pausar ou encerrar sem justificativa.
- Qualquer um pode pausar ou encerrar o casal, sem justificativa.


## 10. API (route handlers)

Todas exigem sessão válida e desbloqueio por PIN, exceto autenticação e health. Entrada validada com Zod; erros genéricos. Rotas reais (sem aliases):

| Método | Rota | Função |
|---|---|---|
| POST | `/api/auth/register` | Cria conta (`ageConfirmed`, `termsAccepted`) |
| POST | `/api/auth/login` | Autentica |
| POST | `/api/auth/unlock` | Desbloqueia o app com PIN |
| POST | `/api/auth/logout` | Encerra a sessão |
| GET | `/api/auth/me` | Usuário + resumo do casal |
| POST | `/api/auth/magic-link` | Pede link de recuperação (resposta sempre genérica) |
| POST | `/api/auth/reset-pin` | Redefine o PIN e revoga sessões |
| POST | `/api/auth/change-pin` | Troca o PIN |
| POST | `/api/couple` | Cria o espaço (`PENDING`) |
| POST | `/api/couple/invite` | Gera ou regenera convite |
| POST | `/api/couple/join` | Aceita convite (`code`, `ageConfirmed`) |
| POST | `/api/couple/status` | `{ action: pause \| resume \| end }` |
| GET | `/api/cards` | Cartas ativas + **minha** resposta |
| PUT | `/api/cards/:cardId/response` | Salva minha resposta |
| DELETE | `/api/cards/:cardId/response` | Apaga minha resposta (bloqueado após revelação) |
| GET | `/api/progress` | Meu progresso; par só como `unknown`/`waiting`/`complete` |
| GET | `/api/matches` | Apenas categorias reveladas |
| GET | `/api/matches/:cardId` | Detalhe do match revelado |
| GET/PUT | `/api/agreements?cardId=` | Lê/edita acordo (sem query = geral) |
| POST | `/api/agreements/:id/confirm` | Confirma o acordo por mim |
| POST | `/api/agreements/:id/status` | `{ action: pause \| resume \| end }` |
| GET | `/api/push/key` | Chave pública VAPID |
| POST | `/api/push/subscribe` | Registra inscrição |
| POST | `/api/push/unsubscribe` | Remove inscrição |
| DELETE | `/api/account` | Apaga conta e dados (LGPD) |
| GET | `/api/health` | Health check |

Regras: rate limit em autenticação, convite e PIN. Nenhuma rota devolve a resposta individual do par. `PUT` de resposta e `GET /api/progress` não variam conforme o estado do par (o progresso do par só aparece como um booleano após eu concluir a categoria).


## 11. Telas

1. Boas-vindas, termos e confirmação 18+
2. Cadastro e login
3. Criação e desbloqueio de PIN
4. Criar casal e compartilhar convite
5. Aceitar convite
6. Catálogo: uma carta por vez, com decisão, intensidade, papel e realidade
7. Progresso por categoria, com “aguardando seu par” e “liberada”
8. Matches (respeitando 9.5), com aviso fixo
9. Detalhe do match e construtor de acordo
10. Configurações: pausar, encerrar, apagar tudo, política de privacidade, termos

UX: mobile-first, tema escuro por padrão, ícone e nome do PWA discretos, texto neutro em notificações, nada sensível em título de aba ou preview de tarefas.

## 12. Segurança e privacidade

- Cálculo de match apenas no servidor.
- Respostas e acordos criptografados em repouso com AES-256-GCM, chave em variável de ambiente, versionada para rotação (`keyVersion`). Protege contra vazamento do banco, mas não é ponta a ponta. Perder a chave torna os dados irrecuperáveis; vazá-la junto com o banco anula a criptografia.
- PIN com Argon2id e backoff progressivo; hash scrypt antigo é regravado no próximo login.
- Logs sem payloads, sem ids de carta e sem decisões; Prisma sem log de query.
- Cookies `httpOnly`, `secure`, `sameSite=strict`. Proteção contra CSRF por `Origin` + JSON.
- Service worker cacheia apenas assets estáticos e a tela `/offline` genérica; nunca API, HTML autenticado ou IndexedDB.
- Cabeçalhos de segurança (CSP, HSTS, X-Frame-Options, Referrer-Policy).
- `PUT` de resposta não varia conforme o estado do par. O progresso do par só aparece como `unknown`/`waiting`/`complete` depois que eu concluo a categoria — nunca em contagens.
- Apagar tudo remove os dados do usuário (respostas, sessões, inscrições) e os dados compartilhados (matches, acordos, convites). A conta e as respostas do par permanecem; o casal vira `ENDED`. “Encerrar” sem apagar é uma ação separada.
- Auditoria mínima em `AuditEvent` (login, bloqueio de PIN, convite criado, par entrou, conta apagada), sem cardId/decisão/IP e com retenção de 90 dias.
- Vida sexual é dado pessoal sensível (LGPD): base legal por consentimento, finalidade declarada, minimização de dados e política de retenção. Termos e política de privacidade como páginas.


## 13. Regras de conteúdo (para qualquer carta, hoje ou no futuro)

- Apenas adultos, apenas com consentimento.
- Sem menores, coerção ou pessoas reais citadas.
- Nenhuma carta incentiva ato em local público ou conduta ilegal.
- Provocação e dominação só com acordo prévio e palavra de parada.
- Textos originais.
- O importador do seed valida o schema com Zod e falha em id duplicado, papeis inválidos ou categoria desconhecida.

### Schema de uma carta (estrutura apenas)

```ts
type Card = {
  id: string;            // slug estável, único
  cat: string;           // categoria
  titulo: string;
  texto: string;
  papeis: [string, string] | null;  // null = carta simétrica
};
```

## 14. Testes (obrigatórios)

**Unidade (domínio)**
- Matriz de match: decisão × papéis × realidade, incluindo `EITHER` (ANY), mesmo papel dos dois e cartas simétricas.
- Reversão silenciosa ao mudar para `PASS`.
- Criptografia AES-256-GCM com rotação de chave; PIN Argon2id e verificação de scrypt legado; backoff progressivo.
- Migração de acordo legado (dupla aprovação → `CONFIRMED`).
- Expiração, uso único e regeneração de convite.

**Integração (API)**
- Nenhuma rota devolve a resposta individual do par, nem em erro ou em log.
- Autorização: usuário fora do casal recebe erro genérico.
- Liberação por categoria (9.5): matches ocultos até os dois concluírem; revelação persistente e travamento pós-revelação (só `PASS`).
- Respostas de `PUT` idênticas independentemente do estado do par.
- Acordo cifrado em repouso e confirmação dupla; edição volta a rascunho.
- Termos registrados e 18+ exigido no cadastro e no join.
- `/api/progress` sem contagem do par.
- `AuditEvent` sem cardId/decisão/IP e com retenção.
- Apagar conta remove os dados do usuário e os compartilhados, preservando a conta/respostas do par.

**Seed**
- Importa sem erro, ids únicos, papeis válidos, categorias conhecidas e nenhuma categoria vazia.
- Carta fora do seed fica `active=false` (não é apagada).

**E2E (Playwright)**
- Fluxo: A cria casal, convida B, ambos respondem uma categoria, match aparece, acordo é confirmado.

## 15. Deploy

- `Dockerfile` multi-stage.
- `docker-compose.yml` para desenvolvimento local (com Postgres) e `docker-compose.prod.yml` para produção (app apenas, Postgres externo).
- `.env.example` com: `DATABASE_URL`, `FIELD_ENCRYPTION_KEY` (alias `RESPONSE_ENC_KEY`), `APP_URL`, `RUN_SEED_ON_START`. Não existe `SESSION_SECRET` (sessão é token opaco).
- Health check em `/api/health`.
- `prisma migrate deploy` + migração de acordos no start; seed opcional via `RUN_SEED_ON_START`.
- README com passos de deploy no Coolify (Traefik/Cloudflare Tunnel), usuário mínimo, backup e restauração.

### 15.1 Banco de dados e hospedagem (Coolify)

**Decisão:** PostgreSQL como recurso do Coolify, separado do app. Não usar SQLite.

**Configuração**
1. Criar um recurso PostgreSQL (versão 16 ou 17) no mesmo projeto do Coolify. O banco NÃO entra no `docker-compose.prod.yml` do app, para sobreviver a redeploys. Para desenvolvimento local, o `docker-compose.yml` pode ter um serviço `postgres` à parte.
2. Acesso público do banco DESLIGADO. O app conecta pela URL interna da rede do Coolify. Nunca expor a porta do Postgres via Traefik ou Cloudflare Tunnel.
3. `DATABASE_URL` interna definida nas variáveis do app no Coolify.
4. No start do container, rodar `prisma migrate deploy` e, em seguida, `scripts/migrate-agreements.ts` (idempotente). Nunca `migrate dev` em produção.
5. Usuário do app com privilégios mínimos (sem superuser).

**Backups**
- Backup agendado diário do Coolify para um bucket S3 privado (por exemplo Cloudflare R2 ou Backblaze B2), com criptografia no destino quando possível.
- Documentar no README o procedimento de restauração e testá-lo pelo menos uma vez antes de ir a produção.

**Chaves e segredos**
- `FIELD_ENCRYPTION_KEY` (e as chaves de e-mail/push) ficam nas variáveis do Coolify, nunca no repositório. Não há `SESSION_SECRET`: a sessão é um token opaco com hash no banco.
- Manter uma cópia da `FIELD_ENCRYPTION_KEY` fora do Coolify e fora do backup do banco (gerenciador de senhas). Perder a chave torna respostas e acordos irrecuperáveis. Vazá-la junto com o banco anula a criptografia.
- A criptografia suporta chave versionada (`keyVersion` no payload criptografado) para rotação.
- `RUN_SEED_ON_START=false` em produção; rode o seed uma vez no primeiro deploy.

**PWA e dados locais**
- O PWA não usa banco local: sem IndexedDB e sem cache do service worker para respostas, acordos ou matches.
- O service worker faz cache apenas de assets estáticos e da tela offline genérica.
- Todo dado sensível vive somente no servidor.

**Opcional (não bloqueia o MVP)**
- Volume ou disco criptografado para o banco, se a infraestrutura permitir.
- Sem PgBouncer e sem réplica nesta fase.

## 16. Fases de implementação

1. **Fundação:** projeto, Docker, Prisma, schema, seed e importador com validação.
2. **Auth:** cadastro, login, PIN, 18+, termos, rate limit.
3. **Casal:** criação, convite, aceite, regras de unicidade.
4. **Respostas:** catálogo, salvar resposta criptografada, progresso.
5. **Match:** função pura, testes de matriz, API com liberação por categoria.
6. **Acordo:** construtor, confirmação dupla, pausar e encerrar.
7. **Privacidade e LGPD:** apagar tudo, páginas legais, cabeçalhos, revisão de logs.
8. **Polimento:** PWA, tema, textos neutros, E2E.

Ao concluir cada fase, rode os testes e pare para revisão antes da próxima.

## 17. Critérios de aceite do MVP

- [x] Dois adultos conseguem se parear por convite de uso único.
- [x] Nenhum endpoint, log ou payload expõe a resposta individual do par.
- [x] O match respeita decisão, papéis e realidade conforme a seção 9.4.
- [x] Mudar para Passo remove o match em silêncio.
- [x] Matches só aparecem quando os dois concluíram a categoria.
- [x] Acordo exige confirmação dos dois.
- [x] Apagar conta remove os dados do usuário e os compartilhados.
- [ ] Todos os testes obrigatórios passam e o deploy sobe com Docker.
  - Testes: unitários + integração + E2E passando. Deploy Docker preparado, mas não executado neste ambiente.

## 18. Instruções ao agente (OpenCode)

1. Leia este PRD inteiro antes de começar e confirme o plano em poucas linhas.
2. Implemente por fases (seção 16), uma de cada vez.
3. Não invente regras. Onde houver ambiguidade, pergunte.
4. Não adicione funcionalidades fora do escopo (seção 3).
5. Nunca registre ou exponha dados sensíveis em log, resposta de API ou mensagem de erro.
6. Escreva os testes junto com o código, não depois.
