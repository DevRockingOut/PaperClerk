# PaperClerk — Implementation Plan

The build takes about 5 hours 15 minutes in seven phases, ordered so the project is demoable at every stage. The important parts come first, so if time runs out you cut from the end.

## What PaperClerk is

PaperClerk turns messy business documents (PDFs, emails, scans) into verified, structured data. It is for teams that retype invoices, orders or forms by hand, and it is built as a reusable portfolio project for AI developer roles and freelance work. The guiding principle: **AI reads, code checks, people handle the exceptions.**

The pipeline has six steps:

1. **Ingest:** a PDF, email or image is uploaded.
2. **Extract:** Claude fills the use case's schema and cites the source line for every field.
3. **Verify:** code checks math, tax rates, formats, required fields and citations.
4. **Route:** a confidence score computed by code decides between auto-approve and human review.
5. **Review:** a person fixes only the doubtful documents.
6. **Export:** approved data goes out by CSV (webhooks later).

Each use case (invoice, purchase order; each works on French and English documents) is one config file: a schema, business rules and an auto-approve threshold. Adding a use case means adding a file, with no code changes.

The web app has four pages: **Inbox** (upload and status), **Review** (document beside the extracted fields), **Use cases** (one card per config) and **Quality** (eval results). An eval command measures accuracy, cost and speed on labeled documents, so model and prompt changes are judged with numbers.

## Key decisions

- **Monorepo with pnpm workspaces:** `apps/api` (NestJS), `apps/web` (React + Vite), `packages/core` (pure TypeScript, no framework). All the logic that matters lives in `core`, so it's easy to test and to reuse.
- **Code computes the confidence score, not the model.** A model's self-rated confidence isn't reliable. The score starts at 1.0 and loses points for failed checks, missing fields, citations that don't match, and retries.
- **Documents become numbered lines of text before extraction.** The model cites line numbers, code confirms the value really appears on that line, and the Review page shows those same numbered lines. That avoids building a PDF viewer in v1.
- **A fake AI provider for tests and demos.** It returns saved answers, so tests run without an API key and the demo works offline.
- **Synthetic invoices for the eval dataset.** A script generates 20 PDFs from JSON, so the correct answers come for free. Vary the layouts and languages, and add 2–3 real public sample invoices so the results stay honest.

## Implementation spec

These rules are fixed for v1. Change them only after eval results justify it.

### Confidence score

Code computes the score. Start at **1.00**, subtract the penalties below, and keep the result between 0 and 1, rounded to 2 decimals. A missing optional field costs nothing.

| Problem                                                                       | Penalty    |
| ----------------------------------------------------------------------------- | ---------- |
| A warning-level rule fails                                                    | −0.10 each |
| A citation doesn't match its line, or is missing for a field that has a value | −0.25 each |
| Extraction needed a retry                                                     | −0.10      |

**Rule levels**

- **Error:** the data is definitely wrong. Examples: totals don't add up, the tax rate is wrong, a required field is missing.
- **Warning:** something looks suspicious but isn't proven wrong. Examples: the invoice date is in the future or more than a year old, the due date is before the invoice date, the total is far above what that vendor usually charges, or a field marked `warnIfMissing` is empty.

Use cases set `warnIfMissing` on optional fields that are usually present, such as a client's PO number.

**Routing**

- **`failed`:** any error-level rule fails, or the output still doesn't match the schema after the retry. These documents still go to the review queue, marked red.
- **`auto_approved`:** the score is at least the use case's threshold (default 0.90) and there are no citation problems.
- **`needs_review`:** everything else.

The penalty values are starting points. Adjust them using the auto-approve precision number from the evals.

### Citations

- The extracted text is split into lines: trailing spaces trimmed, blank lines dropped, numbering starts at **1**. These lines are stored on the document, and the Review page shows the same ones, so the numbers always match.
- Each field is returned as `{ value, lines: number[] }`. A field can cite 1 to 3 lines. A field with no value (`null`) cites no lines (`[]`). Each line item cites its own lines.
- How a citation is checked, by field type:
  - **Text:** ignore case, accents and extra spaces, then check that the value appears within the cited lines.
  - **Numbers:** read every number on the cited lines, in either format (`1 250,00 $` or `$1,250.00`). One must equal the value within ±0.01.
  - **Dates:** read dates written as `2026-11-12`, `12/11/2026`, `12 novembre 2026` or `Nov 12, 2026`. If a date could be day/month or month/day, accept either reading.

### Eval matching

- Fields are matched with the same normalization as citations. Numbers must be within ±0.01, and dates must be the same calendar date.
- `null` expected and `null` returned counts as correct. If only one of them is `null`, it's wrong.
- `lineItems` is correct only if the count is the same and every item matches, in order.
- Numbers reported:
  - Accuracy for each field, and across all fields combined
  - Percentage of documents where every field is correct
  - Auto-approve rate
  - **Auto-approve precision:** of the documents that would be auto-approved, the share where every field is correct. Target: at least 98%.
  - Cost per document
  - Median (p50) and 95th-percentile (p95) processing time
- Cost = tokens × prices from `config/pricing.json`, filled in from Anthropic's pricing page, never hard-coded.

### Synthetic invoices

- **Generator:** `pdfkit`, with a fixed random seed so every run produces the same documents.
- **Variety:** 3 layouts (classic table, compact receipt, two columns) × FR/EN, made-up vendors, 1 to 6 line items.
- **Taxes:** Quebec rates (GST 5%, QST 9.975%). Other provinces come later.
- **Deliberate errors:** 2 invoices have a wrong total. Their answer files include `expectedRoute: "failed"`.
- **Real samples:** 2–3 public sample invoices in `evals/real/`, labeled by hand.

### Extraction prompt

- Return numbers as numbers and dates in ISO format.
- Use `null` when a field isn't in the document. Never guess.
- Cite the source lines for every field.
- Store a `PROMPT_VERSION` constant on every extraction and every eval run.

### API shapes

```ts
Document = { id, filename, mimeType, useCase,
  status: "processing" | "auto_approved" | "needs_review" | "failed" | "approved" | "rejected",
  confidence: number | null, error: string | null, createdAt }

GET /documents/:id → {
  document, lines: string[],
  extraction: {
    fields: Record<string, { value, lines: number[] }>,
    checks: { id, severity, pass, detail }[],
    confidence, route, model, promptVersion,
    usage: { inputTokens, outputTokens, costUsd }, latencyMs, attempts
  } | null,
  review: { action, fields, createdAt } | null
}

POST /documents/:id/review  { action: "approve" | "reject", fields?: Record<string, value> }
// Corrected fields are run through the checks again before saving.

Errors → { error: { code, message } }
```

## File structure

All the logic lives in `packages/core`. The API and the scripts only call it, and the web app only calls the API. Use cases sit in their own folder so adding one never touches the code.

```
paperclerk/
├─ apps/
│  ├─ api/                        # NestJS: thin layer over core
│  │  ├─ prisma/schema.prisma
│  │  ├─ src/
│  │  │  ├─ documents/            # upload, list, detail, background processing
│  │  │  ├─ reviews/
│  │  │  ├─ use-cases/
│  │  │  ├─ evals/
│  │  │  ├─ export/               # CSV
│  │  │  └─ prisma/               # PrismaService
│  │  └─ test/                    # end-to-end tests with FakeProvider
│  └─ web/                        # Vite + React
│     └─ src/
│        ├─ pages/                # Inbox, Review, UseCases, Quality
│        ├─ components/
│        └─ api/                  # typed client + TanStack Query hooks
├─ packages/
│  └─ core/                       # pure TypeScript, no NestJS or React
│     ├─ src/
│     │  ├─ use-case.ts           # defineUseCase
│     │  ├─ rules/                # engine + sumEquals, taxRate, required, validDate
│     │  ├─ normalize/            # numbers, text, dates (FR/EN)
│     │  ├─ document/             # PDF / txt / eml → numbered lines
│     │  ├─ llm/                  # LlmProvider, AnthropicProvider, FakeProvider, prompt
│     │  ├─ citations.ts
│     │  ├─ scoring.ts
│     │  ├─ extract.ts            # extract → validate → retry → verify → score
│     │  └─ eval/                 # comparer + metrics
│     └─ test/
├─ usecases/                      # its own workspace package
│  ├─ invoice.ts
│  └─ purchase-order.ts           # handles French bons de commande too
├─ evals/
│  ├─ invoice/                    # 001.pdf + 001.expected.json …
│  ├─ real/
│  └─ results/                    # saved eval runs (commit the latest for the README)
├─ scripts/                       # generate-invoices.ts, extract.ts, eval.ts
├─ config/pricing.json
├─ docker-compose.yml
├─ .env.example
├─ CLAUDE.md
├─ PLAN.md
├─ README.md
└─ README.fr.md
```

## Phase 0: Setup (15 min)

- [x] pnpm monorepo, TypeScript strict mode, ESLint + Prettier, Vitest
- [x] `docker-compose.yml` with Postgres, plus `.env.example`
- [x] GitHub Actions: lint, type checks and tests on every push

**Done when:** `pnpm test` and `docker compose up db` both work.

## Phase 1: Core library (1h)

All in `packages/core`.

- [x] `defineUseCase({ name, schema, rules, autoApproveAbove })`
- [x] Rules engine: each rule is `{ id, severity: "error" | "warning", check(data) → { pass, detail } }`
- [x] Rule helpers: `sumEquals`, `taxRate` (with a ±0.01 tolerance), `required`, `validDate`
- [x] Number normalization that handles French formats (`1 250,00 $` → `1250.00`)
- [x] Citation check: does the extracted value appear on the line it cites?
- [x] Scoring: confidence from 0 to 1 plus a route (`auto_approved | needs_review | failed`). Any failed error-level rule means `failed`.
- [x] `usecases/invoice.ts` and `usecases/purchase-order.ts`

**Done when:** unit tests cover the totals, the tax math, a fake-sale-style mismatch, a missing field and a bad citation.

## Phase 2: Extraction (45 min)

- [x] Document → numbered lines: PDF text with `unpdf`, plus `.txt` and `.eml` bodies. Images are a stretch goal.
- [x] `LlmProvider` interface: `extract(prompt, jsonSchema) → { data, citations, usage }`, with `AnthropicProvider` and a `FakeProvider`
- [x] Zod → JSON Schema for structured output
- [x] Validate the response with Zod. If it fails, retry once and include the error message in the new prompt.
- [x] Record tokens, cost and latency on every call

**Done when:** `pnpm extract sample.pdf --usecase invoice` prints the fields, citations, check results and confidence.

## Phase 3: API + database (45 min)

- [x] Prisma tables:
  - `documents`: file, hash, use case, status, numbered text
  - `extractions`: data, citations, checks, confidence, model, tokens, cost, latency
  - `reviews`: action, corrected data, timestamp
  - `eval_runs`: use case, model, prompt version, per-field results, overall numbers
- [x] Endpoints: `POST /documents` (upload, with a hash check so the same file isn't processed twice), `GET /documents`, `GET /documents/:id`, `POST /documents/:id/review`, `GET /use-cases`, `GET /evals?useCase=`, `GET /export.csv`
- [x] Process documents in the background after upload, tracked by a status field. A real job queue comes later.

**Done when:** you can upload a PDF with curl and watch it go from `processing` to `needs_review`.

## Phase 4: Evals (45 min)

- [x] `scripts/generate-invoices.ts`: about 20 varied FR/EN PDFs, each with a `.expected.json` answer file
- [x] `pnpm eval --usecase invoice [--model x]`: compares each field after normalization, then prints accuracy per field, overall accuracy, cost per document and median time
- [x] Save results to `eval_runs` and to a JSON file so runs can be compared

**Done when:** the terminal output looks like the one in the deck, with real numbers.

## Phase 5: Web app (1h15)

- [x] Vite + React + TanStack Query + Tailwind, with the sidebar layout
- [x] **Inbox:** upload area and a table of documents with confidence and status (updates automatically)
- [x] **Review:** numbered lines on the left, a form on the right. Clicking a field highlights the line it came from, flagged fields are amber, and the page has Approve / Fix and approve / Reject.
- [x] **Use cases:** read-only cards built from the use-case configs
- [x] **Quality:** latest eval numbers and a chart comparing the previous and latest runs

**Done when:** you can upload a document, review it and approve it without leaving the browser.

## Phase 6: Ship (30 min)

- [ ] README in French and English: the problem, a diagram, "Why I built it this way" (tradeoffs), "How I used AI tools to build this", the eval results, and next steps
- [ ] `docker compose up` starts everything, with `FakeProvider` as the default when there's no API key
- [ ] A 2-minute demo video and screenshots in the README

## If time runs short

Cut in this order:

1. Quality page (keep the eval command)
2. Use cases page
3. Inbox (upload with curl and review by ID)

Never cut Phase 1, the citation check or the evals. They're what makes this project stand out.

## Tech decisions

- **AI provider:** Anthropic. Default model `claude-sonnet-5-5`, set through the `ANTHROPIC_MODEL` environment variable (API key in `ANTHROPIC_API_KEY`).
- **Structured output:** structured outputs (`output_config.format`), with the Zod schema converted to JSON Schema. Forced tool use isn't an option: `claude-sonnet-5-5` rejects a forced `tool_choice`.
- **Model comparison:** run the eval on `claude-sonnet-5-5`, `claude-opus-5-5` and `claude-haiku-5-5`, and put the accuracy and cost numbers in the README to justify the default.
- **Package manager:** pnpm workspaces, no Turborepo.
- **ORM:** Prisma. JSON columns (extractions, citations, checks) are typed with Zod on read, since Prisma types them loosely.

## Decisions log

Claude Code records here any small choice it makes on its own: the date, the decision and why.

| Date       | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                    | Why                                                                                                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-30 | TypeScript pinned to `~6.0` instead of the latest 7.0                                                                                                                                                                                                                                                                                                                                                                                       | typescript-eslint 8 (needed for type-aware lint rules) supports only TypeScript `<6.1`                                                                                    |
| 2026-11-30 | Phase 0 scaffolds only `packages/core` and `usecases/`; `apps/api` and `apps/web` are created in Phases 3 and 5                                                                                                                                                                                                                                                                                                                             | Avoids empty placeholder packages                                                                                                                                         |
| 2026-11-30 | Workspace packages are consumed as TypeScript source (`exports` → `.ts`, `moduleResolution: Bundler`, no build step)                                                                                                                                                                                                                                                                                                                        | Simplest setup for Vitest and the scripts; revisit if NestJS needs compiled output in Phase 3                                                                             |
| 2026-11-30 | Node 24 and Postgres 17; `docker-compose.yml` has only the `db` service for now                                                                                                                                                                                                                                                                                                                                                             | Node 24 matches the local version; api/web services are added in Phase 6                                                                                                  |
| 2026-11-30 | Dev tooling (TypeScript, ESLint, Prettier, Vitest) is installed once at the workspace root                                                                                                                                                                                                                                                                                                                                                  | One version of each tool for every package                                                                                                                                |
| 2026-11-30 | `pnpm lint` also runs `prettier --check`, so Prettier reformatted CLAUDE.md and PLAN.md (whitespace and table alignment only)                                                                                                                                                                                                                                                                                                               | Keeps CI formatting checks green                                                                                                                                          |
| 2026-11-30 | CI actions bumped to `actions/checkout@v7`, `pnpm/action-setup@v6`, `actions/setup-node@v7`                                                                                                                                                                                                                                                                                                                                                 | Latest major versions (checked via repo tags); v4 was outdated                                                                                                            |
| 2026-11-30 | `zod@^4.6` added to `packages/core`; core re-exports `z` and use cases import it from there                                                                                                                                                                                                                                                                                                                                                 | Schema introspection uses `instanceof`, so use cases must share core's Zod instance                                                                                       |
| 2026-11-30 | Field kinds come from the schema (`z.iso.date()` → date, `z.number()` → number, `z.string()` → text); `warnIfMissing` is `.meta({ warnIfMissing: true })`, and `defineUseCase` appends a `warnIfMissing:<field>` warning rule for each                                                                                                                                                                                                      | Keeps the `defineUseCase({ name, schema, rules, autoApproveAbove })` signature (chosen with the user)                                                                     |
| 2026-11-30 | Each line-item sub-field cites its own lines; `lineItems` is `{ value: item[], lines: [] }` where each item is `Record<string, { value, lines }>`                                                                                                                                                                                                                                                                                           | Per-field citations (chosen with the user), wrapped so the API's `fields: Record<string, { value, lines }>` shape is unchanged                                            |
| 2026-11-30 | A rule whose inputs are `null` passes with detail `skipped: <field> missing`; `sumEquals` callers write `gst ?? 0` for taxes that may be absent                                                                                                                                                                                                                                                                                             | `required`/`warnIfMissing` already count the gap, so it isn't penalised twice                                                                                             |
| 2026-11-30 | Extra warning helper `lineItemAmounts`: quantity × unit price = amount (±0.01)                                                                                                                                                                                                                                                                                                                                                              | Approved by the user; a warning because discounts and rounded unit prices break it legitimately                                                                           |
| 2026-11-30 | `validDate` reads the system clock (server-local date), max age 365 days; tests use Vitest fake timers                                                                                                                                                                                                                                                                                                                                      | Simpler than injecting a clock                                                                                                                                            |
| 2026-11-30 | Use cases declare `const rules: Rule<T>[]` before calling `defineUseCase`                                                                                                                                                                                                                                                                                                                                                                   | TypeScript can't infer the rule helpers' type through the `defineUseCase` argument object                                                                                 |
| 2026-11-30 | Citation number check returns both readings of an ambiguous separator (`1,250` → 1250 and 1.25) plus the pieces of space-grouped numbers; `parseNumber` picks thousands                                                                                                                                                                                                                                                                     | Citations should not fail on format ambiguity; a lenient match still catches invented values                                                                              |
| 2026-11-30 | `usecases/index.ts` is a temporary barrel                                                                                                                                                                                                                                                                                                                                                                                                   | A loader that scans `usecases/` should replace it when the API/scripts need it, so adding a use case needs no code change                                                 |
| 2026-11-30 | The "total far above what this vendor usually charges" warning is not built                                                                                                                                                                                                                                                                                                                                                                 | Needs vendor history from the database; revisit after Phase 3                                                                                                             |
| 2026-11-30 | Structured outputs (`output_config.format`) instead of tool use                                                                                                                                                                                                                                                                                                                                                                             | `claude-sonnet-5-5` returns a 400 on a forced `tool_choice`; structured outputs guarantee schema-shaped JSON with no "did it call the tool?" check (chosen with the user) |
| 2026-11-30 | `LlmProvider.extract(prompt, jsonSchema)` returns `{ data, model, usage }`; `data` is the raw cited JSON (`{ value, lines }` per field) and `extract.ts` validates it and splits values from citations                                                                                                                                                                                                                                      | Keeps providers generic and puts validation in one place; citations travel inside `data` instead of a separate `citations` property                                       |
| 2026-11-30 | Unusable model output (refusal, `max_tokens`, invalid JSON) throws `LlmOutputError` carrying the usage; `extract` treats it like a Zod failure and retries. Network/auth errors propagate                                                                                                                                                                                                                                                   | The failed call is still billed, so its tokens count; infrastructure errors aren't the model's fault and shouldn't cost a retry penalty                                   |
| 2026-11-30 | Zod validates the cited shape, then the plain data against the use case schema; the retry prompt includes `z.prettifyError` output                                                                                                                                                                                                                                                                                                          | The API strips constraints it doesn't support (`maxItems`, `minimum`), so Zod enforces them                                                                               |
| 2026-11-30 | When both attempts fail, `fields` is `null`, no rules run, and the score function decides (`failed`)                                                                                                                                                                                                                                                                                                                                        | Nothing valid to check                                                                                                                                                    |
| 2026-11-30 | `AnthropicProvider` passes the schema through the SDK's `transformJSONSchema`; `toJsonSchema` drops Zod's date regex because `format: "date"` covers it                                                                                                                                                                                                                                                                                     | Unsupported constraints go into descriptions instead of a 400; saves prompt tokens                                                                                        |
| 2026-11-30 | `AnthropicProvider` leaves thinking/effort at the model defaults, no refusal fallbacks, `max_tokens` 16000, non-streaming                                                                                                                                                                                                                                                                                                                   | Simplest working setup; tune effort with eval numbers in Phase 4                                                                                                          |
| 2026-11-30 | `FakeProvider` takes saved answers in its constructor (one per call); the CLI uses `<file>.fake.json` when `ANTHROPIC_API_KEY` is unset                                                                                                                                                                                                                                                                                                     | Chosen with the user                                                                                                                                                      |
| 2026-11-30 | `config/pricing.json` holds per-model USD per million tokens (Sonnet 5.5, Opus 5.5, Haiku 5.5), Zod-validated; a model with no price throws, except zero-token calls (FakeProvider) which cost 0                                                                                                                                                                                                                                            | Prices from the Anthropic pricing table as of 2026-11-30; Haiku 5.5's higher rate above 100K prompt tokens isn't modelled (extraction prompts are far smaller)            |
| 2026-11-30 | Latency is the wall time of all model calls in one extraction, retries included                                                                                                                                                                                                                                                                                                                                                             | What a user waits for                                                                                                                                                     |
| 2026-11-30 | `.eml` parsed with `postal-mime`; From/Subject/Date are kept as the first lines, then the text body (or a simple tag strip of the HTML body)                                                                                                                                                                                                                                                                                                | Chosen with the user; headers often name the vendor and invoice number                                                                                                    |
| 2026-11-30 | `usecases/index.ts` now scans its folder and exports `loadUseCases()` / `loadUseCase(name)`, replacing the barrel                                                                                                                                                                                                                                                                                                                           | The CLI needs lookup by name, and adding a use case must not need a code change                                                                                           |
| 2026-11-30 | Scripts are a workspace package (`scripts/`) run with `tsx`; `pnpm-workspace.yaml` allows esbuild's install script                                                                                                                                                                                                                                                                                                                          | Node's built-in type stripping can't resolve core's extensionless imports; pnpm fails the install when esbuild's script is not allowed                                    |
| 2026-11-30 | `@anthropic-ai/sdk` pinned to `~1.14.0`                                                                                                                                                                                                                                                                                                                                                                                                     | 1.15.0 was published today and the pnpm minimum-release-age policy rejects it                                                                                             |
| 2026-11-30 | Phase 2 sample: `samples/invoice-sample.pdf` (built once with pdfkit outside the repo) and `invoice-sample.pdf.fake.json`                                                                                                                                                                                                                                                                                                                   | The invoice generator comes in Phase 4 (chosen with the user)                                                                                                             |
| 2026-11-30 | Docker `db` is published on host port 5433; `DATABASE_URL` and CI use 5433                                                                                                                                                                                                                                                                                                                                                                  | A native PostgreSQL on 5432 answered localhost connections first (chosen with the user)                                                                                   |
| 2026-11-30 | The API runs with `tsx` (no build step); constructor parameters use explicit `@Inject()` and there is no `emitDecoratorMetadata`; one `AppModule`                                                                                                                                                                                                                                                                                           | esbuild and Vitest don't emit decorator metadata; consumes core as TS source like the scripts (chosen with the user). Feature modules would only add wiring               |
| 2026-11-30 | Prisma 7.10 with the `prisma-client` generator into `apps/api/src/generated/` (gitignored, run on `postinstall`); `prisma.config.ts` loads the root `.env`; `allowBuilds` adds Prisma                                                                                                                                                                                                                                                       | `prisma@latest` is an 8.0 release candidate; generated code shouldn't be committed                                                                                        |
| 2026-11-30 | Uploaded bytes are stored in `documents.file` (bytea); `mimeType` comes from the extension; uploads are capped at 10 MB; a file with no text is refused (422 `UNREADABLE_DOCUMENT`)                                                                                                                                                                                                                                                         | No file storage to set up; the extension is what decides how the file is read; scanned PDFs need OCR (later)                                                              |
| 2026-11-30 | A duplicate upload (same SHA-256, any use case) returns 200 with the existing document; a new one returns 201                                                                                                                                                                                                                                                                                                                               | Chosen with the user                                                                                                                                                      |
| 2026-11-30 | With no API key the API uses FakeProvider with `<FAKE_ANSWERS_DIR>/<filename>.fake.json` (default `samples/`); no saved answer → `failed`. Added `samples/invoice-sample-review.pdf` (+ answer), which routes to `needs_review` (old date, no PO)                                                                                                                                                                                           | Lets the curl check run offline (chosen with the user); Phase 6 still owns the docker default                                                                             |
| 2026-11-30 | When processing throws (provider down, no saved answer) the document becomes `failed` with no extraction, and the reason goes in `documents.error` (returned as `document.error` since 2026-12-01, shown on the Review page); documents left `processing` by a restart are re-queued on startup                                                                                                                                             | The status enum has no separate error state; the file is stored, so redoing the work is cheap                                                                             |
| 2026-11-30 | `GET /documents/:id` adds `extraction.citationIssues: { field, problem, detail }[]`; `extraction.fields` is `{}` when the output never matched the schema                                                                                                                                                                                                                                                                                   | Phase 5 needs the flagged fields (chosen with the user)                                                                                                                   |
| 2026-11-30 | Review: allowed on `auto_approved`, `needs_review` and `failed` (else 409 `NOT_REVIEWABLE`). Approve merges `fields` over the extracted values and always re-runs schema + rules: unknown field or schema failure → 422 `INVALID_FIELDS`, an error-level failure → 422 `CHECKS_FAILED`, warnings are allowed. Reject takes no `fields` (400). The review stores the final values and checks; the response is the `GET /documents/:id` shape | Error-level refusal chosen with the user; always re-checking means a `failed` document must be fixed before approval                                                      |
| 2026-11-30 | `GET /export.csv?useCase=` (required): one row per approved/auto-approved document, reviewed values win, `lineItems` as a JSON cell in the use case's field order, formula-looking text prefixed with `'`                                                                                                                                                                                                                                   | Columns differ per use case (chosen with the user); jsonb reorders keys; avoids spreadsheet formula injection                                                             |
| 2026-11-30 | `GET /documents` returns an array, newest first, no pagination; `GET /use-cases` returns `{ name, autoApproveAbove, fields, rules: { id, severity }[] }`; `GET /evals` returns runs newest first, with `fieldResults`/`summary` validated as any JSON until Phase 4 sets their shape                                                                                                                                                        | Simplest shapes the spec leaves open                                                                                                                                      |
| 2026-11-30 | API e2e tests (Vitest + supertest, FakeProvider) run against `paperclerk_test`, migrated by `prisma migrate deploy` in a global setup; CI gets a Postgres service                                                                                                                                                                                                                                                                           | Chosen with the user. Only `Date` is faked (it keeps ticking: Prisma 7 sets `createdAt` client-side)                                                                      |
| 2026-11-30 | Nest's own errors (unknown route, 413) use the HTTP status name as `code`; unexpected errors are logged and return 500 `INTERNAL_ERROR`                                                                                                                                                                                                                                                                                                     | Every error has the `{ error: { code, message } }` shape                                                                                                                  |
| 2026-12-01 | `pdfkit` added to the `scripts` package; `pnpm generate-invoices` writes `evals/invoice/NNN.pdf`, `NNN.expected.json` and `NNN.pdf.fake.json`. Seed 20261201, invoice dates fixed between 2026-08-17 and 2026-11-24, pdfkit creation date fixed                                                                                                                                                                                             | Byte-identical files on every run. Once the dates are a year old, `validDate` warns: change `FIRST_DATE` and regenerate                                                   |
| 2026-12-01 | Answer files are `{ expectedRoute, fields }`; every synthetic invoice sets `expectedRoute` (`failed` for the 2 wrong totals, which are $100 too high, `auto_approved` otherwise)                                                                                                                                                                                                                                                            | So "expected route matched" covers every document, as in the target output                                                                                                |
| 2026-12-01 | Saved fake answers carry 4 deliberate mistakes (004 date +1 day, 009 total +$1, 012 vendor cites the wrong line, 018 drops the PO number); a test in `scripts/test/eval.test.ts` pins the metrics they produce                                                                                                                                                                                                                              | Chosen with the user: an offline run exercises every metric instead of scoring 100%                                                                                       |
| 2026-12-01 | Numeric dates are only printed when the day is above 12; the classic table prints the quantity before the description                                                                                                                                                                                                                                                                                                                       | Avoids ambiguity no reader could resolve: `05/10/2026`, and a French `2 740,37 $` flattening into one number                                                              |
| 2026-12-01 | Eval matching: a failed extraction (no valid output) counts every field wrong; a document with no answer file stops the run; a provider error (network, auth) stops the run                                                                                                                                                                                                                                                                 | Nothing to grade, and a silent skip would inflate the numbers                                                                                                             |
| 2026-12-01 | Processing time is the extraction's `latencyMs` (model calls, retries included); percentiles use the nearest rank; documents run one at a time                                                                                                                                                                                                                                                                                              | Same number the API records; parallel calls would skew latencies                                                                                                          |
| 2026-12-01 | Real samples go in `evals/real/<use case>/` (none yet, chosen with the user)                                                                                                                                                                                                                                                                                                                                                                | The eval needs to know which use case a real sample belongs to                                                                                                            |
| 2026-12-01 | Each run is saved to `evals/results/<YYYY-MM-DDTHH-mm>_<use case>_<model>.json` (UTC) and to `eval_runs` (`fieldResults` = per-document results, `summary` = the numbers); the shapes are Zod schemas in core that `GET /evals` now validates with. If the database can't be reached the run only warns                                                                                                                                     | The JSON file alone is enough to compare runs                                                                                                                             |
| 2026-12-01 | `scripts` depends on `@paperclerk/api`, which exports `saveEvalRun` (`@paperclerk/api/save-eval-run`); `scripts/tsconfig.json` sets `allowImportingTsExtensions`                                                                                                                                                                                                                                                                            | The database stays owned by the API package; the generated Prisma client imports `.ts` files                                                                              |
| 2026-12-01 | `evals/` added to `.prettierignore`                                                                                                                                                                                                                                                                                                                                                                                                         | Generated JSON files; the generator writes `JSON.stringify` output                                                                                                        |
| 2026-12-01 | Web app: Vite 8, React 19, `react-router` 8 (declarative `BrowserRouter`), TanStack Query 5, Tailwind 4 via `@tailwindcss/vite`; English UI only                                                                                                                                                                                                                                                                                            | Router chosen with the user; the Review page needs a URL per document                                                                                                     |
| 2026-12-01 | The browser calls `/api/*`; the Vite dev server proxies it to `localhost:<PORT>` (read from the root `.env`, default 3000). No CORS on the API                                                                                                                                                                                                                                                                                              | Chosen with the user; no API change                                                                                                                                       |
| 2026-12-01 | Response types live in `apps/web/src/api/types.ts`, reusing `import type` from `@paperclerk/core` (dev dependency); responses aren't Zod-parsed in the browser                                                                                                                                                                                                                                                                              | Chosen with the user; type imports are erased, so no core code is bundled                                                                                                 |
| 2026-12-01 | Flagged (amber) fields: a citation issue on the field or cell, or a failed check whose id is `<rule>:<field>` (`lineItemAmounts` → `lineItems`); checks naming no field are only listed above the form                                                                                                                                                                                                                                      | Chosen with the user; relies on the rule-id convention of the helpers                                                                                                     |
| 2026-12-01 | Review form: every scalar and line-item cell is editable, rows can't be added or removed. Approve is disabled once something changed; Fix and approve sends only the changed fields (plus any the extraction lacks); a decimal comma is accepted in numbers                                                                                                                                                                                 | Chosen with the user; the server re-runs schema and rules either way                                                                                                      |
| 2026-12-01 | Polling: the document list every 1.5 s while one is `processing`, else every 10 s; a document page polls only while `processing`                                                                                                                                                                                                                                                                                                            | "Updates automatically" without a push channel                                                                                                                            |
| 2026-12-01 | Quality chart is plain CSS bars (previous vs latest accuracy per field, plus all fields), in the use case's field order; the 98% precision target is repeated in the web app                                                                                                                                                                                                                                                                | Chosen with the user (no chart dependency); web imports only types from core                                                                                              |
| 2026-12-01 | `apps/web` tests cover the pure helpers only (`test/review-form.test.ts`); no DOM tests                                                                                                                                                                                                                                                                                                                                                     | Chosen with the user                                                                                                                                                      |
| 2026-12-01 | Web theme: warm paper palette as Tailwind `@theme` tokens in `src/index.css` (canvas, surface, line, ink, muted, amber accent), Inter via `@fontsource-variable/inter`, icons from `lucide-react`; shared `PageHeader`/`Card`/`EmptyState`/`Button`/`Select` in `components/ui.tsx`; light theme only                                                                                                                                       | Chosen with the user to match a reference design; Inter is self-hosted so the offline demo keeps its font                                                                 |
| 2026-12-01 | Logo: a dark rounded square with an amber page, folded corner and check mark (`components/Logo.tsx`, also `public/favicon.svg`), tagline "Document checks"                                                                                                                                                                                                                                                                                  | "AI reads, code checks" (chosen with the user)                                                                                                                            |
| 2026-12-01 | `sumEquals(field, terms, termsLabel)` takes a label for what it adds up; the message reads "total is 5472.27, but subtotal + GST + QST add up to 5471.27". The Review page no longer shows rule ids (still listed on the Use cases page)                                                                                                                                                                                                    | Chosen with the user: "the sum" didn't say of what, and rule ids are developer jargon. Checks already stored in the database keep their old wording                       |
| 2026-12-01 | The web app says "Document type" instead of "use case" (picker, table column, sidebar, page title "Document types"). Code, API (`useCase`, `/use-cases`), the `/use-cases` route and `usecases/` keep the old name. Inbox shows confidence and thresholds as whole percentages, with a 3-step "how it works" strip                                                                                                                          | Chosen with the user: "use case" is jargon for non-technical users                                                                                                        |
| 2026-12-01 | `GET /documents` (and the upload response) also returns `model` (the extraction's model, `null` until read). Inbox, Review and Quality show a "Demo data" badge with a tooltip when results come from FakeProvider (model `fake`)                                                                                                                                                                                                           | Chosen with the user: saved sample answers look like real results                                                                                                         |
| 2026-12-01 | Rules carry `describe(label)` (a plain sentence; custom rules write their own) and fields a `label` (`.meta({ label })`, else "invoiceNumber" → "Invoice number"). `GET /use-cases` returns `fields[].label` and `rules[].description`. The Document types page shows labels, sentences, and severity as "Must pass" / "−10%"                                                                                                               | Chosen with the user: ids like `sumEquals:subtotal` and camelCase names are developer jargon                                                                              |
| 2026-12-01 | Export CSV (asked by the user): `GET /export.csv` takes optional `ids` (comma-separated UUIDs; ids that aren't approved/auto-approved are skipped; one id → file named after the document, e.g. `018.csv`). Inbox: checkboxes on approved/auto-approved rows plus select-all, "Export N selected" (disabled when nothing or mixed document types are selected). Review page: exports that document only                                     |
| 2026-12-01 | Documents also return `error` (the stored reason processing failed before any extraction, else `null`); the Review page shows it in the red banner                                                                                                                                                                                                                                                                                          | Chosen with the user: a generic "processing failed" left people guessing                                                                                                  |
