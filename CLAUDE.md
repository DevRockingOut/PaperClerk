# CLAUDE.md

## Project

PaperClerk: an AI pipeline that turns business documents into verified, structured data.
PLAN.md is the source of truth: product description, spec, file structure and phases.
Read it before starting any work.

## How to work

- Work one phase at a time, in order. Never start the next phase on your own.
- At the end of a phase, run `pnpm lint && pnpm typecheck && pnpm test`, check the
  phase's "Done when", tick its boxes in PLAN.md, then stop and report:
  what you built, the files you changed, what you verified,
  and anything you assumed or skipped.
- If something in PLAN.md is unclear or seems wrong, ask. Don't guess.
  If you must decide something small, note it under "Decisions log" in PLAN.md.

## Git

- Never commit, push, or change git history (no `git commit`, `git push`,
  `git reset`, `git rebase`, `git stash`). I review and commit each phase myself.
- In your end-of-phase report, suggest a commit message
  (e.g. `feat(core): rules engine and scoring`).

## Scope

- Build only what PLAN.md lists. No auth, job queue, webhooks, extra pages,
  or extra dependencies unless I ask.
- Don't change spec values (penalties, thresholds, tolerances, API shapes) without asking.
- Prefer the simplest solution that meets the spec. No abstractions "for later".

## Architecture rules

- All business logic lives in `packages/core`: pure TypeScript, no NestJS or React.
- `apps/api` is a thin layer: validate input, call core, save to the database.
- `apps/web` only calls the API. No business logic in the frontend.
- Use cases live in `usecases/`. Adding one must never require a code change.

## Code style

- TypeScript strict mode. No `any`. Zod at every boundary
  (AI output, API input, JSON columns read from Prisma).
- Small, named functions. Comments explain _why_, not _what_.
- Code, comments and commit messages in English. READMEs in English and French.

## Testing

- Every module in `packages/core` ships with unit tests (Vitest).
- Tests never call the real Anthropic API. Use `FakeProvider`.
- A bug fix comes with a test that would have caught it.

## Secrets and config

- `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL` come from `.env` (never committed).
  Keep `.env.example` up to date.
- Model prices come from `config/pricing.json`, never hard-coded.

## Commands

- `pnpm test` / `pnpm lint` / `pnpm typecheck`
- `docker compose up` starts Postgres, the API and the web app
- `pnpm extract <file> --usecase <name>` and `pnpm eval --usecase <name> [--model <id>]`
- `pnpm api` starts the API in watch mode (needs `docker compose up -d db`; set `PORT` if 3000 is taken)
- `pnpm web` starts the web app on http://localhost:5173; it proxies `/api` to the API's `PORT`
