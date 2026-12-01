import { useUseCases } from "../api/hooks";
import type { FieldSpec, UseCaseInfo } from "../api/types";
import { ErrorMessage } from "../components/ErrorMessage";

export function UseCasesPage() {
  const useCases = useUseCases();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Use cases</h1>
        <p className="mt-1 text-sm text-slate-500">
          One config file per use case in <code>usecases/</code>. Read-only.
        </p>
      </div>
      {useCases.error && <ErrorMessage error={useCases.error} />}
      {useCases.isPending && <p className="text-sm text-slate-500">Loading…</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        {useCases.data?.map((useCase) => (
          <UseCaseCard key={useCase.name} useCase={useCase} />
        ))}
      </div>
    </div>
  );
}

function UseCaseCard({ useCase }: { useCase: UseCaseInfo }) {
  return (
    <article className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
      <header className="flex items-baseline justify-between">
        <h2 className="text-lg font-semibold">{useCase.name}</h2>
        <span className="text-sm text-slate-500">
          Auto-approve at ≥ {useCase.autoApproveAbove.toFixed(2)}
        </span>
      </header>
      <section>
        <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">
          Fields
        </h3>
        <ul className="space-y-1 text-sm">
          {useCase.fields.map((field) => (
            <FieldItem key={field.name} field={field} />
          ))}
        </ul>
      </section>
      <section>
        <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">Rules</h3>
        <ul className="space-y-1 text-sm">
          {useCase.rules.map((rule) => (
            <li key={rule.id} className="flex items-center gap-2">
              <span
                className={`rounded px-1.5 py-0.5 text-xs ${
                  rule.severity === "error"
                    ? "bg-red-100 text-red-800"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {rule.severity}
              </span>
              <code className="text-slate-700">{rule.id}</code>
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}

function FieldItem({ field }: { field: FieldSpec }) {
  return (
    <li>
      <div className="flex items-center gap-2">
        <code className="text-slate-800">{field.name}</code>
        <span className="text-xs text-slate-500">{field.kind}</span>
        {field.warnIfMissing && (
          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-700">
            warn if missing
          </span>
        )}
      </div>
      {field.kind === "items" && (
        <ul className="mt-1 ml-4 space-y-0.5 border-l border-slate-200 pl-3">
          {field.itemFields.map((item) => (
            <li key={item.name} className="flex items-center gap-2">
              <code className="text-slate-700">{item.name}</code>
              <span className="text-xs text-slate-500">{item.kind}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
