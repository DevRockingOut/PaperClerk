import {
  BadgeCheck,
  Download,
  FileText,
  FileUp,
  LayoutGrid,
  ScanSearch,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useDocuments, useUseCases } from "../api/hooks";
import { DemoDataBadge, FAKE_MODEL } from "../components/DemoDataBadge";
import { ErrorMessage } from "../components/ErrorMessage";
import { ExportButton, isExportable } from "../components/ExportButton";
import { StatusBadge } from "../components/StatusBadge";
import { UploadArea } from "../components/UploadArea";
import { Card, EmptyState, PageHeader, Select, Spinner } from "../components/ui";
import { formatDateTime, formatPercent } from "../lib/format";

const CHECKBOX = "h-4 w-4 cursor-pointer accent-accent disabled:cursor-not-allowed";

// Explains the pipeline to a first-time visitor before they upload anything.
const STEPS: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: FileUp,
    title: "Upload",
    text: "Choose a document type, then upload your file.",
  },
  {
    icon: ScanSearch,
    title: "Extract and check",
    text: "AI extracts the fields and checks them against your document type rules.",
  },
  {
    icon: BadgeCheck,
    title: "Approve",
    text: "Documents with a high confidence score are approved automatically. The rest wait for your review.",
  },
  {
    icon: Download,
    title: "Export",
    text: "Download approved documents as a CSV for your spreadsheet or accounting tool.",
  },
];

function Step({
  number,
  icon: Icon,
  title,
  text,
}: {
  number: number;
  icon: LucideIcon;
  title: string;
  text: string;
}) {
  return (
    <li className="flex gap-3 rounded-xl border border-line bg-surface p-4">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-ink">
        <Icon className="h-4.5 w-4.5" strokeWidth={1.75} />
      </span>
      <div className="min-w-0">
        <p className="font-semibold">
          <span className="text-accent-ink tabular-nums">{number}.</span> {title}
        </p>
        <p className="mt-0.5 text-sm text-muted">{text}</p>
      </div>
    </li>
  );
}

export function InboxPage() {
  const documents = useDocuments();
  const useCases = useUseCases();
  const navigate = useNavigate();
  const [chosen, setChosen] = useState<string>();
  const useCase = chosen ?? useCases.data?.[0]?.name;
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());

  // Derived from the live list, so a document that disappears or changes status drops out.
  const exportable = documents.data?.filter((d) => isExportable(d.status)) ?? [];
  const selected = exportable.filter((d) => checked.has(d.id));
  const selectedTypes = new Set(selected.map((d) => d.useCase));
  const [exportType] = selectedTypes;
  const allChecked = exportable.length > 0 && selected.length === exportable.length;

  function toggle(id: string) {
    setChecked((previous) => {
      const next = new Set(previous);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            Inbox
            {documents.data?.some((d) => d.model === FAKE_MODEL) && (
              <DemoDataBadge>
                No API key was set, so some of these documents were read from saved sample answers,
                not by a live AI model.
              </DemoDataBadge>
            )}
          </span>
        }
        subtitle="Upload business documents, review only what looks wrong, export clean data as CSV."
      />
      <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {STEPS.map((step, index) => (
          <Step key={step.title} number={index + 1} {...step} />
        ))}
      </ol>
      {useCases.error && <ErrorMessage error={useCases.error} />}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Upload</h2>
          {useCases.data && (
            <div className="flex items-center gap-2 text-sm text-muted">
              <span>Document type</span>
              <Select
                icon={LayoutGrid}
                label="Document type"
                value={useCase ?? ""}
                options={useCases.data.map((u) => u.name)}
                onChange={setChosen}
              />
            </div>
          )}
        </div>
        <UploadArea useCase={useCase} />
      </section>
      {documents.error && <ErrorMessage error={documents.error} />}
      <Card
        title="Documents"
        actions={
          documents.data &&
          documents.data.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm text-muted">
                {selectedTypes.size > 1
                  ? "Select documents of one type to export"
                  : "Click a document to review it, or tick approved ones to export"}
              </span>
              <ExportButton
                useCase={exportType ?? ""}
                ids={selectedTypes.size === 1 ? selected.map((d) => d.id) : []}
              >
                {selected.length > 0 ? `Export ${String(selected.length)} selected` : "Export CSV"}
              </ExportButton>
            </div>
          )
        }
      >
        {documents.isPending && (
          <div className="px-5 py-6">
            <Spinner />
          </div>
        )}
        {documents.data?.length === 0 && (
          <EmptyState icon={FileText} title="No documents yet">
            Upload an invoice above. It shows up here while it's being read.
          </EmptyState>
        )}
        {documents.data && documents.data.length > 0 && (
          <table className="w-full text-left text-sm">
            <thead className="text-muted">
              <tr className="border-b border-line">
                <th className="w-0 py-3 pr-1 pl-5">
                  <input
                    type="checkbox"
                    aria-label="Select all approved documents"
                    checked={allChecked}
                    disabled={exportable.length === 0}
                    onChange={() => {
                      setChecked(new Set(allChecked ? [] : exportable.map((d) => d.id)));
                    }}
                    className={CHECKBOX}
                  />
                </th>
                <th className="px-5 py-3 font-medium">Document</th>
                <th className="px-5 py-3 font-medium">Document type</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 text-right font-medium">Confidence</th>
                <th className="px-5 py-3 font-medium">Uploaded</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {documents.data.map((document) => (
                <tr
                  key={document.id}
                  // The filename stays a real link (keyboard, middle-click, open in new tab);
                  // the rest of the row, except the checkbox cell, is a mouse shortcut to the same page.
                  onClick={(event) => {
                    if ((event.target as HTMLElement).closest("a, [data-no-navigate]")) return;
                    void navigate(`/documents/${document.id}`);
                  }}
                  className="cursor-pointer hover:bg-sidebar"
                >
                  <td data-no-navigate className="cursor-default py-3 pr-1 pl-5">
                    {isExportable(document.status) && (
                      <input
                        type="checkbox"
                        aria-label={`Select ${document.filename} for export`}
                        checked={checked.has(document.id)}
                        onChange={() => {
                          toggle(document.id);
                        }}
                        className={CHECKBOX}
                      />
                    )}
                  </td>
                  <td className="px-5 py-3">
                    <Link
                      to={`/documents/${document.id}`}
                      className="flex items-center gap-2 font-medium hover:text-accent-ink"
                    >
                      <FileText className="h-4 w-4 text-subtle" strokeWidth={1.75} />
                      {document.filename}
                    </Link>
                  </td>
                  <td className="px-5 py-3 text-muted">{document.useCase}</td>
                  <td className="px-5 py-3">
                    <StatusBadge status={document.status} />
                  </td>
                  <td className="px-5 py-3 text-right tabular-nums">
                    {formatPercent(document.confidence)}
                  </td>
                  <td className="px-5 py-3 text-muted">{formatDateTime(document.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
