# Quizzie

Parents upload worksheets as PDFs or photos, AI turns them into online quizzes, and children take them. The design is in [docs/](docs/README.md).

## Layout

| Path | What it is |
|---|---|
| `apps/api` | The API: Node.js, Fastify, Drizzle ORM on PostgreSQL |
| `apps/web` | The web app: TanStack Start in SPA mode, Tailwind, shadcn/ui on Base UI |
| `packages/contract` | Zod schemas shared by the API and the web app, and the AI contracts' JSON Schema files generated from them |
| `example` | A standalone prototype of the quiz screen ([example/README.md](example/README.md)) |

## Running it locally

You need [mise](https://mise.jdx.dev) (it installs the pinned Node and pnpm versions) and Docker.

```bash
mise install
pnpm install
cp apps/api/.env.example apps/api/.env
pnpm db:up
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Then open http://localhost:5173 and sign in as a test parent. The API runs on http://127.0.0.1:3000, and the web app reaches it through `/api`.

### Signing in

`AUTH_MODE` in `apps/api/.env` picks the sign-in ([Signing in during local development](docs/architecture.md#signing-in-during-local-development)):

- `development` (the default): pick a test parent, no password. The API refuses to start this way in production.
- `supabase`: real email and password accounts. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` from the Supabase project (**Project Settings → API Keys**). In Supabase, **Authentication → URL Configuration** must have `http://localhost:5173` as the Site URL or in the Redirect URLs, or the confirmation and password reset links won't come back to the app.

The API reloads when `.env` changes. Reload the web app after switching.

## Quizzes

The app owner can also import quizzes: **Import** on the Quizzes page takes a contract A response ([Contract A response](docs/ai-contract.md#contract-a-response)) as a file or pasted JSON, such as a reply saved by `pnpm ai:compare`, and saves it as a draft. Parents don't see it. In development the import page also offers the samples in `packages/contract/samples/`. One of them, the water cycle, has unanswered questions, so it shows what stops a quiz from being published.

## Checks

```bash
pnpm check
```

This runs Biome, the type checks, the contract's JSON Schema check and the tests. The API tests use the `quizzie_test` database that `pnpm db:up` creates.

## Database changes

Change `apps/api/src/db/schema.ts`, then generate a migration and review the SQL it writes to `apps/api/drizzle/`:

```bash
pnpm --filter @quizzie/api db:generate --name describe-the-change
pnpm db:migrate
```

Migrations run as a deploy step, never when the API starts.

To make quizzes from PDFs and photos, set `AI_PROVIDER=openrouter` and `OPENROUTER_API_KEY` in `apps/api/.env` and restart the API. Then, signed in as the app owner, choose a default model under Settings → Making quizzes and use **Make a quiz**. To compare models on a folder of quiz files, run `pnpm ai:compare <folder> --models <model,model>`. To compare marking models, run `pnpm ai:compare-marking --models <model,model>`. Every AI call costs money; see [Calling the model](docs/ai-contract.md#calling-the-model).

To browse and edit the local database, run `pnpm db:studio` and open https://local.drizzle.studio. It uses `DATABASE_URL` from `apps/api/.env`.

## Contract changes

After changing an AI contract schema in `packages/contract/src`, regenerate its JSON Schema files and commit them. CI fails if they are out of date.

```bash
pnpm --filter @quizzie/contract json-schema
```
