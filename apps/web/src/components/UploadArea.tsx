import { FileUp } from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { useUpload } from "../api/hooks";
import { ErrorMessage } from "./ErrorMessage";

// The formats the API can read into numbered lines.
const ACCEPTED = ".pdf,.txt,.eml";

/** Drop zone for one use case; the page owns the use-case picker. */
export function UploadArea({ useCase }: { useCase: string | undefined }) {
  const upload = useUpload();
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function send(files: FileList | null) {
    if (!files || !useCase) return;
    // One at a time: each upload's error is shown before the next starts.
    for (const file of Array.from(files)) {
      await upload.mutateAsync({ file, useCase }).catch(() => undefined);
    }
    if (input.current) input.current.value = "";
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    void send(event.dataTransfer.files);
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        disabled={!useCase || upload.isPending}
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => {
          setDragging(false);
        }}
        onDrop={onDrop}
        className={`flex w-full cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-9 transition-colors disabled:cursor-not-allowed ${
          dragging
            ? "border-accent bg-accent-soft/50"
            : "border-line-strong bg-surface hover:bg-sidebar"
        }`}
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-well text-muted">
          <FileUp className="h-5 w-5" strokeWidth={1.75} />
        </span>
        <span className="mt-3 font-semibold">
          {upload.isPending ? "Uploading…" : "Upload a document to extract its fields"}
        </span>
        <span className="mt-1 text-sm text-muted">
          PDF, TXT or EML, up to 10 MB · read as <strong>{useCase ?? "…"}</strong>
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept={ACCEPTED}
        multiple
        className="hidden"
        onChange={(event) => void send(event.target.files)}
      />
      {upload.error && <ErrorMessage error={upload.error} />}
    </div>
  );
}
