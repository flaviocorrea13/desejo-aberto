# Desejo Aberto

MVP de PWA para casais adultos descobrirem, em privado, as fantasias que têm em comum.
Cada pessoa responde 60 cartas no próprio celular; o app revela só a interseção. O que não
combina nunca aparece — nem em tela, nem em log, nem em notificação.

> **18+** · Uso por adultos, com consentimento. Terceiros não estão no app: qualquer encontro
> com outra pessoa é combinado fora dele.

---

## Stack

- **Next.js 16** (App Router) + **React 19** + **TypeScript** estrito
- **Tailwind CSS 4**
- **PostgreSQL 16** + **Prisma 6** (driver adapter `@prisma/adapter-pg`)
- **PWA** (manifest + service worker mínimo, sem cache de conteúdo autenticado)
- **Testes**: Vitest (unitários) + integração com **Postgres real** via PGlite (sem Docker)
- **Deploy**: Dockerfile + docker-compose, pronto para **Coolify**

---

## Regras do produto implementadas

| Regra | Como foi implementada |
|---|---|
| Login por e-mail + PIN de 6 dígitos | PIN com **Argon2id** + salt, backoff progressivo, sessão HttpOnly e re-lock após 12h |
| Conta sem nome/foto, 18+ e termos | Só e-mail; 18+ no cadastro e no aceite do convite; `termsAcceptedAt` registrado |
| Casal pendente | O espaço nasce `PENDING` e vira `ACTIVE` quando a segunda pessoa entra |
| Convite de 16 caracteres, 48h, uso único, regenerável | 80 bits de entropia; banco guarda **apenas o hash** e os 4 últimos dígitos; rate limit na geração |
| Sem ver respostas do par | O endpoint de cartas devolve somente a **sua** resposta; nada do par |
| Match só na interseção | Cálculo exclusivamente no servidor, sobre as duas respostas decifradas em memória |
| Liberação por categoria | O match é gravado, mas só aparece quando **os dois** respondem todas as cartas ativas da categoria |
| Categoria travada após revelação | Depois de liberada, só é possível marcar `Passo`; promoções são bloqueadas e a revelação não volta atrás |
| Passo nunca exposto | `PASS` não gera match, não gera aviso, não aparece para o outro lado |
| Reversão silenciosa | Trocar para Passo (ou remover a resposta) apaga a linha `Match` em transação |
| Respostas cifradas em repouso | AES-256-GCM em `Response.payloadEnc`; a tabela não tem coluna `decision`/`reality` |
| Acordos cifrados em repouso | AES-256-GCM em `Agreement.contentEnc` (limites, regras, saúde, parada, depois) |
| Notificações neutras | Push genérico: “Tem novidade no espaço de vocês.” |
| Apagar tudo (LGPD) | Remove conta, sessões, respostas, matches, acordos e convites; casal passa a `ENDED` |
| Acordo do casal | Rascunho → confirmado pelos dois; qualquer um pausa/encerra; editar volta a rascunho |
| Auditoria mínima | `AuditEvent` só com login, bloqueio de PIN, convite criado, par entrou e conta apagada; 90 dias |

### Matriz de match

Decisão: `Quero` ou `Talvez` dos dois lados. `Passo` de qualquer lado derruba.

Papéis (cartas com papel):

```
A + B        → combina
B + A        → combina
A + Tanto faz→ combina
Tanto faz+Tanto faz → combina
A + A        → NÃO combina
sem escolha  → NÃO combina
```

Realidade:

|  | Só fantasia | Talvez no futuro | Quero de verdade |
|---|---|---|---|
| **Só fantasia** | ✅ | ✅ | ❌ |
| **Talvez no futuro** | ✅ | ✅ | ✅ |
| **Quero de verdade** | ❌ | ✅ | ✅ |

`Talvez + Talvez = match`.

### Enums internos × PRD

Os nomes internos são estáveis (não há re-criptografia de payloads). Mapeamento:

| PRD | Código |
|---|---|
| `YES` / `MAYBE` / `PASS` | `WANT` / `MAYBE` / `PASS` |
| `WOULD` / `WANT` / `WANT_A_LOT` | `OPEN` / `YES` / `VERY` |
| `FANTASY_ONLY` / `MAYBE_LATER` / `FOR_REAL` | `FANTASY` / `MAYBE_FUTURE` / `REAL` |
| `ANY` | `EITHER` |

---

## Rodando localmente

Requisitos: Node 20.9+ (testado em Node 26), PostgreSQL 16.

```bash
cp .env.example .env
# edite DATABASE_URL, FIELD_ENCRYPTION_KEY e APP_URL

npm install
npx prisma migrate deploy
npx tsx scripts/migrate-agreements.ts   # idempotente; no-op em banco novo
npm run db:seed                         # importa as 60 cartas
npm run dev
```

Abra `http://localhost:3000`.

### Variáveis obrigatórias

| Variável | O que é |
|---|---|
| `DATABASE_URL` | Conexão Postgres |
| `FIELD_ENCRYPTION_KEY` | Chave AES-256 de 32 bytes em base64/hex. Aceita lista separada por vírgula para rotação (a primeira é a atual). `RESPONSE_ENC_KEY` ainda funciona como alias depreciado |
| `APP_URL` | URL pública, usada nos links de e-mail e no check de Origin |

Opcionais: `RESEND_API_KEY` + `MAIL_FROM` (e-mail de recuperação de PIN), `VAPID_*`
(push), `ENFORCE_ORIGIN_CHECK`, `RUN_SEED_ON_START`, `COOKIE_SECURE` (use `false` apenas no
compose local em HTTP; em produção o padrão é `true`).

Gerar chave de criptografia:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Gerar chaves de push:

```bash
npm run vapid
```

Sem `RESEND_API_KEY`, o link de recuperação aparece no console em desenvolvimento.
Em produção o token nunca é logado.

---

## Migração de acordos legados

A migration `0002_privacy` adiciona `contentEnc`/`keyVersion` e o novo status
(`DRAFT`/`CONFIRMED`/`PAUSED`/`ENDED`), mantendo as colunas antigas por segurança.
O script `scripts/migrate-agreements.ts` cifra o conteúdo e converte:

- os dois aprovaram o próximo nível no modelo antigo → `CONFIRMED`;
- qualquer outro caso → `DRAFT`;
- `PAUSED`/`ENDED` são preservados.

Ele é idempotente e roda no entrypoint após `prisma migrate deploy`. Para inspecionar antes:

```bash
npx tsx scripts/migrate-agreements.ts --dry-run
```

A remoção das colunas antigas e da tabela `AgreementLevelApproval` fica para uma
migration futura, depois de confirmar a migração em produção.

---

## API (resumo) e mapa do PRD

Respostas seguem `{ ok: true, data }` ou `{ ok: false, error: { code, message } }`.

| PRD | Implementado |
|---|---|
| `POST /api/auth/register` | igual |
| `POST /api/auth/login` | igual |
| `POST /api/auth/pin/verify` | `POST /api/auth/unlock` |
| `POST /api/couple` | igual |
| `POST /api/couple/invite` | igual |
| `POST /api/couple/join` | igual (com `ageConfirmed: true`) |
| `GET /api/cards` | igual (inclui a **sua** resposta) |
| `GET /api/answers/me` | `GET /api/cards` (só a sua resposta) |
| `PUT /api/answers/:cardId` | `PUT /api/cards/:cardId/response` |
| `GET /api/progress` | igual (só o seu progresso; par só como “aguardando”) |
| `GET /api/matches` | igual |
| `GET/PUT /api/agreements/:cardId` | `GET/PUT /api/agreements?cardId=` (sem query = acordo geral) |
| `POST /api/agreements/:cardId/confirm` | `POST /api/agreements/:id/confirm` |
| `POST /api/couple/pause` | `POST /api/couple/status` com `{ action }` |
| `DELETE /api/account` | igual (com `{ confirm: "APAGAR" }`) |

Extras: `POST /api/auth/magic-link`, `POST /api/auth/reset-pin`, `POST /api/auth/change-pin`,
`POST /api/auth/logout`, `GET /api/auth/me`, `DELETE /api/cards/:cardId/response`,
`POST /api/agreements/:id/status`, `/api/push/*`, `GET /api/health`.

---

## Testes

```bash
npm test              # unitários + integração
npm run test:unit     # regras de match, seed, criptografia, DTOs, backoff, migração
npm run test:integration
npx playwright install chromium   # uma vez
npm run test:e2e      # fluxo completo em navegador (PGlite + Next na porta 3101)
```

A suíte de integração **não precisa de Docker**: sobe um PGlite (Postgres em WASM) como
servidor TCP, aplica as migrations reais e exercita os controllers de verdade. O E2E sobe
o mesmo banco e o Next em modo dev via `scripts/e2e-server.mjs`.

Cobertura principal:

- matriz completa de papéis × realidades × decisões;
- seed com exatamente 60 cartas, ids únicos, papéis válidos e distribuição por categoria;
- cadastro/login/bloqueio progressivo por PIN, convite de uso único, rate limit e regeneração;
- match aparecendo apenas na revelação da categoria, travamento pós-revelação e reversão para Passo;
- `PUT` de resposta invariante ao estado do par (sem `matchActive`);
- varredura de vazamento em todas as respostas de API (`PASS`, e-mail do par, `payloadEnc`,
  `pinHash`, ids internos);
- banco sem coluna de decisão em claro e ciphertext sem texto legível;
- acordo cifrado, confirmação dupla, edição que volta a rascunho, pausa/retomada/encerramento;
- `/api/progress` sem contagem do par;
- `AuditEvent` sem cardId/decisão/IP e expiração de 90 dias;
- Argon2id + rehash transparente de hash scrypt antigo;
- exclusão de conta preservando a conta e as respostas do par;
- duas respostas simultâneas convergindo com advisory lock;
- fluxo E2E: A cria casal, convida B, os dois concluem uma categoria, o match aparece e o
  acordo é confirmado pelos dois.

---

## Deploy e operação (Coolify)

### Local vs. produção

- `docker-compose.yml`: **desenvolvimento local**, com um serviço `postgres` descartável.
- `docker-compose.prod.yml`: **produção**, só o app. O Postgres é externo.
- `Dockerfile`: multi-stage; o entrypoint roda `prisma migrate deploy`, a migração de acordos
  e, **somente se `RUN_SEED_ON_START=true`**, o seed do catálogo.

```bash
cp .env.example .env.production   # ajuste DATABASE_URL para o banco externo
docker compose -f docker-compose.prod.yml up -d --build
```

No primeiro deploy, rode o seed uma vez (`RUN_SEED_ON_START=true`) ou manualmente:

```bash
docker compose -f docker-compose.prod.yml exec app npx tsx prisma/seed.ts
```

Depois volte `RUN_SEED_ON_START=false` (padrão) para não reescrever o catálogo a cada start.

### 15.1 Postgres no Coolify (recurso separado)

1. Crie um recurso **PostgreSQL 16 ou 17** no mesmo projeto do Coolify. Ele **não** entra no
   compose do app, para sobreviver a redeploys.
2. Deixe o **acesso público desligado**. O app conecta pela URL interna da rede do Coolify.
   Nunca exponha a porta do Postgres via Traefik ou Cloudflare Tunnel.
3. Defina `DATABASE_URL` interna nas variáveis do app.
4. O start do container roda **`prisma migrate deploy`**. Nunca use `migrate dev` em produção.
5. Use um usuário de aplicação sem superuser. Exemplo (ajuste nomes/senha):

```sql
CREATE ROLE desejo_app LOGIN PASSWORD 'senha-forte';
GRANT CONNECT ON DATABASE desejo_aberto TO desejo_app;
GRANT USAGE ON SCHEMA public TO desejo_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO desejo_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO desejo_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO desejo_app;
```

### Variáveis no Coolify

Obrigatórias: `DATABASE_URL`, `FIELD_ENCRYPTION_KEY`, `APP_URL`.
Recomendadas: `RESEND_API_KEY`, `MAIL_FROM`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
`VAPID_SUBJECT`, `ENFORCE_ORIGIN_CHECK=true`, `RUN_SEED_ON_START=false`.
Não existe `SESSION_SECRET`: a sessão é um token opaco aleatório, com hash no banco.

### Domínio e TLS

- Configure o domínio no Coolify (Traefik) ou via **Cloudflare Tunnel**.
- `APP_URL` precisa ser exatamente a origem pública (esquema + host), porque o check de
  `Origin` usa esse valor.
- HSTS só é enviado em produção; use sempre HTTPS.
- O banco nunca deve passar pelo proxy público.

### Chaves e segredos

- `FIELD_ENCRYPTION_KEY` fica nas variáveis do Coolify, nunca no repositório.
- Guarde uma cópia **fora do Coolify e fora do backup do banco** (gerenciador de senhas).
  Perder a chave torna respostas e acordos irrecuperáveis; vazar a chave junto com o banco
  anula a criptografia.
- A chave suporta rotação: `"chaveNova,chaveAntiga"` (a primeira cifra; as antigas decifram).

### Backup e restauração

- Configure o backup agendado **diário** do Coolify para um bucket S3 privado (Cloudflare R2,
  Backblaze B2 ou equivalente), com criptografia no destino quando disponível.
- Mantenha retenção definida (ex.: 7 diários + 4 semanais) e teste a restauração **antes** de
  ir a produção.
- Procedimento de restauração:
  1. Crie um Postgres vazio no Coolify.
  2. Restaure o dump com `pg_restore` (ou o mecanismo do provedor) no banco novo.
  3. Aponte `DATABASE_URL` do app para o banco restaurado.
  4. Suba o app; o entrypoint aplica migrations pendentes e a migração de acordos.
  5. Valide `GET /api/health` e faça login com uma conta de teste.
- Sem PgBouncer e sem réplica nesta fase.


---

## Estrutura

```
prisma/
  schema.prisma            # modelo de dados
  migrations/              # 0001_init, 0002_privacy, 0003_category_reveal
  seed.ts                  # importador idempotente do catálogo
seed/cards.seed.json       # as 60 cartas (fonte da verdade)
scripts/
  migrate-agreements.ts    # cifra acordos legados (idempotente, com --dry-run)
  generate-icons.mjs       # ícones PNG do PWA
  generate-vapid.ts        # chaves de push
src/
  app/
    (auth)/                # registrar, entrar, desbloquear, recuperar, redefinir
    (app)/                 # painel, cartas, matches, acordo, ajustes (protegidas)
    api/                   # route handlers finos
    legal/                 # privacidade e termos
    offline/               # tela offline genérica do PWA
  server/
    auth.ts                # sessão, PIN, magic link, casal
    audit.ts               # eventos mínimos + retenção
    crypto.ts              # AES-256-GCM, Argon2id, scrypt legado, tokens, convites
    match.ts               # recomputação do match com advisory lock
    reveal.ts              # liberação de matches por categoria
    serializers.ts         # DTOs com campos fechados (nada de vazamento)
    controllers/           # toda a lógica, testável sem HTTP
    db.ts env.ts errors.ts # infraestrutura
  lib/                     # vocabulário, regras puras de match, tipos de API
tests/
  unit/                    # regras, privacidade, criptografia, migração, PWA
  integration/api.test.ts  # fluxo completo contra Postgres real
  e2e/flow.spec.ts         # fluxo de navegador (Playwright)
docker-compose.yml         # local, com Postgres
docker-compose.prod.yml    # produção, sem Postgres
```

Por que controllers separados das rotas: as rotas só leem cookie/JSON e devolvem a
resposta; os controllers recebem `{ token, ip }` e são exercitados diretamente na suíte
de integração — incluindo as garantias de privacidade.

---

## Privacidade e segurança (implementação, não promessa)

- **Respostas e acordos cifrados** com AES-256-GCM; a chave vive só em variável de ambiente,
  com `keyVersion` para rotação. A criptografia protege contra vazamento do banco, mas não é
  ponta a ponta: o servidor decifra para calcular o match e exibir o conteúdo.
- **Perder a chave torna respostas e acordos irrecuperáveis**; vazar a chave junto com o banco
  anula a criptografia. Guarde uma cópia fora do banco e do backup.
- **Cálculo de match no servidor**, em transação com `pg_advisory_xact_lock` por
  `(casal, carta)`, idempotente.
- **Sem histórico de match**: reversão apaga a linha; não há “match revogado” consultável.
- **DTOs de lista fechada**: `MatchDetail` expõe papéis, realidade e intensidade dos dois.
- **Progresso do par nunca é exibido em números**; só “aguardando seu par” quando a sua
  categoria terminou.
- **Logs** sem payloads, sem ids de carta e sem decisões; Prisma sem log de query.
- **Rate limit** em login, cadastro, recuperação, desbloqueio e convite; backoff progressivo
  do PIN (1 min, 5 min, 15 min, 1 h).
- **Convite**: hash SHA-256 no banco; o código completo só é mostrado uma vez.
- **CSRF**: cookie `SameSite=Strict` + checagem de `Origin` + JSON obrigatório.
- **PWA sem cache autenticado**: o service worker guarda apenas assets estáticos e a tela
  `/offline` genérica; nunca API, HTML autenticado ou IndexedDB.
- **Headers**: CSP, HSTS, X-Frame-Options, Referrer-Policy, `frame-ancestors 'none'`,
  `X-Robots-Tag: noindex`.
- **Auditoria** sem cardId, decisão ou IP; retenção de 90 dias.

### Decisões de produto

- `Talvez + Talvez` conta como match.
- Recuperação de conta por **link mágico** de uso único (20 min) que redefine o PIN e
  revoga todas as sessões.
- Push **discreto** e opcional, com texto neutro.
- Código/schema em inglês; UI e textos em PT-BR.
- Apagar a conta remove os dados do usuário e os compartilhados (matches, acordos, convites);
  a conta e as respostas do par continuam, e o casal fica `ENDED`. “Encerrar” sem apagar é
  uma ação separada.

---

## Editando o catálogo

`seed/cards.seed.json` é validado com Zod na importação. O import falha (sem gravar nada)
se não houver exatamente 60 cartas, houver id duplicado/fora do padrão, `papeis` inválido
ou texto vazio.

Cartas que saíram do arquivo não são apagadas: ficam com `active = false`, para preservar
respostas antigas e não quebrar a contagem das categorias.

> Cartas futuras devem manter o tom sugestivo/adulto sem ato explícito, apenas adultos,
> apenas consentimento, nada de menores/coerção/pessoas reais e nada que incentive atos em
> local público.

---

## Fora do escopo do MVP

Upload de fotos/vídeos, chat, perfil público, busca por outras pessoas, grupos com mais de
dois adultos e jogos extras.
