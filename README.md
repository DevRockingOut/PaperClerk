# PaperClerk

[Français](README.fr.md)

PaperClerk turns business documents (PDF invoices, purchase orders, emails) into verified, structured data. Claude reads the document, code checks every value, and a person only looks at the documents that fail the checks.

> **AI reads, code checks, people handle the exceptions.**

## The problem

Plenty of teams still retype invoices and orders by hand. Getting an LLM to read a document is the easy part. The hard part is knowing when to trust what it read. An extraction that looks fine but has one wrong digit in the total does more damage than one that fails loudly.

So PaperClerk never takes the model's word for anything:

- Every value must cite the line of the document it came from, and code checks that the value really is on that line.
- Business rules (totals add up, tax rates are correct, dates make sense) run as plain code.
- A confidence score is computed by code from those checks, not reported by the model. It decides whether a document is approved automatically or sent to a person.
- An eval set of labeled documents measures accuracy, cost and speed, so a prompt or model change is judged on numbers.

## Quick start

You need Docker.

```bash
docker compose up --build
```

Open http://localhost:8080. This starts Postgres, the API and the web app. The API applies the database migrations on startup. The Quality page fills in once you run `pnpm eval`.

**No API key needed.** With no `ANTHROPIC_API_KEY`, the API uses `FakeProvider`, which returns saved answers instead of calling Claude. You can upload these files (they're in the repo):

| File                                | What happens                                       |
| ----------------------------------- | -------------------------------------------------- |
| `samples/invoice-sample.pdf`        | Auto-approved                                      |
| `samples/invoice-sample-review.pdf` | Needs review (old invoice date, no PO number)      |
| `evals/invoice/001.pdf` … `020.pdf` | Synthetic invoices, French and English, 3 layouts  |
| `evals/invoice/007.pdf`, `014.pdf`  | Failed: the total is $100 higher than the line sum |

Results from saved answers show a "Demo data" badge. Any other file is marked `failed` because there is no saved answer for it.

**With Claude:** copy `.env.example` to `.env`, set `ANTHROPIC_API_KEY` (and optionally `ANTHROPIC_MODEL`, default `claude-sonnet-5-5`), then run `docker compose up` again. Any PDF, `.txt` or `.eml` then works.

The API is also reachable through the web server, e.g. `curl http://localhost:8080/api/documents`. Set `WEB_PORT` to use a port other than 8080.

## How it works

```mermaid
flowchart LR
    A[Upload<br/>PDF · .txt · .eml] --> B[Numbered lines]
    B --> C[Extract<br/>Claude fills the schema<br/>and cites line numbers]
    C -->|output doesn't match the schema| C2[Retry once<br/>with the error]
    C2 --> D
    C --> D[Verify<br/>citations + business rules]
    D --> E[Score<br/>computed by code]
    E -->|score ≥ threshold,<br/>no citation problem| F[Auto-approved]
    E -->|warnings or<br/>citation problems| G[Needs review]
    E -->|an error-level rule fails| H[Failed]
    G --> R[Review page<br/>a person fixes or rejects]
    H --> R
    R -->|corrected values are<br/>checked again| I[Approved]
    F --> X[CSV export]
    I --> X
```

1. **Ingest:** the upload becomes numbered lines of text. Those same lines are sent to the model and shown on the Review page, so line numbers always match.
2. **Extract:** Claude returns every field as `{ value, lines }` through structured outputs. If the output doesn't match the schema, it retries once with the validation error in the prompt.
3. **Verify:** code checks each citation (text, numbers in French or English format, dates in several formats) and runs the document type's rules.
4. **Route:** the score starts at 1.00 and loses 0.10 per failed warning, 0.25 per bad or missing citation and 0.10 for a retry. A failed error-level rule means `failed`. A score at or above the threshold (0.90 by default) with no citation problems means `auto_approved`. Anything else is `needs_review`.
5. **Review:** the Review page shows the numbered lines next to the form. Clicking a field highlights its source line, flagged fields are amber, and "View original" opens the uploaded file.
6. **Export:** approved documents are exported as CSV.

The web app has four pages: **Inbox** (upload and status), **Review**, **Document types** (the rules of each use case, read-only) and **Quality** (eval results).

## Why I built it this way

- **Code computes the confidence score, not the model.** A model's self-rated confidence isn't reliable. Points lost for failed checks and bad citations can be explained to a user, and tuned against eval numbers.
- **Numbered lines instead of a PDF viewer.** Citing line numbers makes every value checkable by code with simple string and number matching, and the Review page shows the same lines. The tradeoff: the layout is lost, which is why the Review page also links to the original file. Bounding boxes would be more precise but need OCR coordinates and a PDF viewer.
- **Structured outputs, not tool use.** The Zod schema is converted to JSON Schema and passed as the output format, so the response is always shaped JSON. Zod still validates it, because some constraints (`minimum`, `maxItems`) aren't enforced by the API. One retry with the error message fixes most failures, and costs 0.10 of confidence so it's visible.
- **Warnings vs errors.** A wrong total is an error and routes to `failed`. An old invoice date is only suspicious, so it's a warning that lowers the score. That keeps the review queue for real doubts.
- **A fake provider.** Tests and the demo run without an API key or network, and a saved answer gives the same result every time.
- **Synthetic eval invoices.** Generating them from JSON gives exact answers for free. The weakness is that they're cleaner than real documents; adding hand-labeled real samples is on the list below.
- **All logic in `packages/core`.** It's plain TypeScript, so it's tested without NestJS or React. The API validates input, calls core and saves to Postgres; the web app only calls the API.
- **Simple over scalable for v1.** Documents are processed in the background inside the API process, tracked by a status field, and files are stored in Postgres. No job queue, no file storage, no auth: each is easy to add once it's needed.

## How I used AI tools to build this

I built PaperClerk with Claude Code, working as the reviewer and decision maker rather than typing most of the code.

- **A written spec first.** `PLAN.md` describes the product, the fixed rules (penalties, thresholds, citation matching, API shapes), the file structure and seven phases, each with a "done when" check. It was the source of truth for every session.
- **Working rules in `CLAUDE.md`.** One phase at a time; lint, type checks and tests at the end of each phase; no commits by the AI; ask instead of guessing; no spec changes or extra dependencies without asking; tests never call the real API.
- **One phase, one review, one commit.** At the end of a phase, Claude Code reported what it built and what it assumed. I read the diff, ran the app, asked for changes and committed it myself.
- **Decisions are written down.** Each small choice the AI made, or that I made when it asked, went into the decisions log at the end of `PLAN.md` with the reason. It's a record of the tradeoffs, and it kept later sessions consistent with earlier ones.
- **Tests as the safety net.** Every core module ships with unit tests, and the API has end-to-end tests against a real Postgres database, all using the fake provider.

The AI wrote code fast. My work was the spec, the decisions and the review, and that's where the quality came from.

## Eval results

> **Pending.** Real runs on Claude haven't been made yet. This section will be filled with `pnpm eval` results on the three models below.

The eval set has 20 synthetic invoices (French and English, 3 layouts, 1 to 6 line items, 2 with a deliberately wrong total) generated from JSON, so the correct answers are known exactly. Fields are compared after the same normalization as citations.

| Model               | Field accuracy | All fields correct | Auto-approved | Auto-approve precision (target ≥ 98%) | Cost / doc | p50 / p95 time |
| ------------------- | -------------- | ------------------ | ------------- | ------------------------------------- | ---------- | -------------- |
| `claude-sonnet-5-5` | —              | —                  | —             | —                                     | —          | —              |
| `claude-opus-5-5`   | —              | —                  | —             | —                                     | —          | —              |
| `claude-haiku-5-5`  | —              | —                  | —             | —                                     | —          | —              |

**Auto-approve precision** is the number that matters most: of the documents PaperClerk would approve with no human, the share where every field is correct. Costs come from `config/pricing.json`.

To reproduce:

```bash
pnpm eval --usecase invoice --model claude-sonnet-5-5
pnpm eval --usecase invoice --model claude-opus-5-5
pnpm eval --usecase invoice --model claude-haiku-5-5
```

## Adding a document type

A document type (a "use case" in the code) is one file in `usecases/`: a Zod schema, a list of rules and an auto-approve threshold. The API, the web app and the eval command pick it up with no code change.

```ts
const rules: Rule<PurchaseOrder>[] = [
  required("poNumber"),
  sumEquals("total", (d) => [d.subtotal, d.gst ?? 0, d.qst ?? 0], "subtotal + GST + QST"),
  taxRate("gst", "subtotal", 0.05),
  validDate("orderDate"),
  // A custom rule is an object with id, severity, describe and check.
];

export const purchaseOrder = defineUseCase({
  name: "purchase-order",
  schema,
  autoApproveAbove: 0.9,
  rules,
});
```

Two are included: `invoice` and `purchase-order`, each handling French and English documents with Quebec taxes (GST 5%, QST 9.975%).

## Project structure

```
apps/api        NestJS API (thin layer over core), Prisma, end-to-end tests
apps/web        React + Vite + TanStack Query + Tailwind
packages/core   Rules, citations, scoring, extraction, providers, eval metrics
usecases/       One file per document type
evals/          Labeled documents and saved runs
scripts/        extract, eval, generate-invoices, seed-evals
config/         Model prices
```

<details>
<summary><strong>Local development</strong></summary>

Needs Node 24 and pnpm.

```bash
pnpm install
cp .env.example .env
docker compose up -d db        # Postgres on port 5433
pnpm --filter @paperclerk/api exec prisma migrate deploy
pnpm api                       # API on http://localhost:3000 (set PORT if it's taken)
pnpm web                       # web app on http://localhost:5173
```

| Command                                      | What it does                                                     |
| -------------------------------------------- | ---------------------------------------------------------------- |
| `pnpm test` / `pnpm lint` / `pnpm typecheck` | Checks (the API tests use a `paperclerk_test` database)          |
| `pnpm extract <file> --usecase invoice`      | Extracts one file and prints fields, citations, checks and score |
| `pnpm eval --usecase invoice [--model <id>]` | Runs the eval set and saves the run to `evals/results/`          |
| `pnpm generate-invoices`                     | Regenerates the 20 synthetic invoices (fixed seed)               |
| `pnpm seed-evals`                            | Loads `evals/results/` into an empty `eval_runs` table           |

Tests never call the Anthropic API: they use `FakeProvider`.

</details>

## Next steps

- Real runs on the three models, and hand-labeled real invoices in `evals/real/`
- OCR for scanned PDFs and images
- A job queue, then webhooks to send approved data to other systems
- A warning when a total is far above what a vendor usually charges (needs vendor history)
- Taxes for provinces other than Quebec
- Authentication, and pagination on the document list
