# MyJourney

Aplicação de bem-estar com respiração guiada, diário emocional, lições, sons para relaxar, lembretes e acompanhamento GAD-7.

## O que foi corrigido

- autenticação real com senha em bcrypt e sessão em cookie `HttpOnly`;
- sincronização do perfil, diário, progresso, favoritos, lembretes e estatísticas com o backend;
- persistência de progresso e favoritos após recarregar ou trocar de dispositivo;
- API compatível com SQLite no desenvolvimento e PostgreSQL serverless em produção;
- rotas de diário, lembretes e GAD-7 validadas e isoladas por usuário;
- scripts de execução, tratamento central de erros e inicialização automática do schema;
- áudios extraídos do JavaScript para arquivos cacheáveis (o `app.js` caiu de 11,45 MB para cerca de 130 KB);
- fluxo de cadastro com Termos de Uso e Política de Privacidade acessíveis;
- layout responsivo, tema claro/escuro, foco visível e suporte a movimento reduzido.

## Estrutura

```text
api/index.js                  função serverless da Vercel
backend/src/app.js            aplicação Express
backend/src/database/         adaptador SQLite/PostgreSQL e schema
backend/src/routes/           autenticação, sync, diário, lembretes e GAD-7
frontend/                     aplicação web estática
test/api.test.js              testes de integração da API
vercel.json                   rotas, cache e cabeçalhos de produção
```

## Desenvolvimento local

Requer Node.js 20 ou superior.

```bash
npm install
copy .env.example .env
npm start
```

Abra `http://localhost:3000`. Sem `DATABASE_URL`, o SQLite é criado automaticamente em `backend/data/myjourney.sqlite`.

Para desenvolvimento com reinício automático:

```bash
npm run dev
```

## Verificação

```bash
npm run check
npm test
npm audit
```

Os testes cobrem cadastro, login, sessão, sincronização, diário, lembretes, GAD-7, perfil, troca de e-mail/senha e exclusão da conta.

## Deploy na Vercel

1. Crie ou vincule o projeto na Vercel.
2. No Marketplace da Vercel, conecte um PostgreSQL serverless (por exemplo, Neon ou Supabase) ao projeto.
3. Confirme que a integração criou `DATABASE_URL` nos ambientes Production e Preview.
4. Crie `JWT_SECRET` com pelo menos 32 caracteres aleatórios nos mesmos ambientes.
5. Execute:

```bash
npx vercel deploy
npx vercel deploy --prod
```

O schema é criado de forma idempotente na primeira requisição. Não use SQLite na Vercel: o sistema de arquivos das Functions não é persistente.

## API

| Método | Rota | Função |
|---|---|---|
| `GET` | `/api/health` | saúde da API e tipo de banco |
| `POST` | `/api/auth/register` | criar conta |
| `POST` | `/api/auth/login` | iniciar sessão |
| `POST` | `/api/auth/logout` | encerrar sessão |
| `GET` | `/api/auth/me` | consultar usuário atual |
| `PATCH` | `/api/auth/profile` | atualizar nome |
| `PATCH` | `/api/auth/email` | trocar e-mail |
| `PATCH` | `/api/auth/password` | trocar senha |
| `DELETE` | `/api/auth/account` | excluir conta e dados |
| `GET/PUT` | `/api/sync` | ler/gravar estado completo do app |
| `GET/POST/PUT/DELETE` | `/api/diary` | diário emocional |
| `GET/POST/PATCH/DELETE` | `/api/reminders` | lembretes |
| `GET/POST` | `/api/gad7` | resultados GAD-7 |

## Nota de saúde

O GAD-7 é uma ferramenta de rastreio, não um diagnóstico. O MyJourney não substitui atendimento médico ou psicológico. Em risco imediato no Brasil, procure o SAMU (192), a Polícia (190) ou apoio emocional pelo CVV (188).
