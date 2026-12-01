import { useRef, useState, type DragEvent } from "react";
import { useUpload, useUseCases } from "../api/hooks";
import { ErrorMessage } from "./ErrorMessage";

// The formats the API can read into numbered lines.
const ACCEPTED = ".pdf,.txt,.eml";

export function UploadArea() {
  const useCases = useUseCases();
  const upload = useUpload();
  const [chosen, setChosen] = useState<string>();
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const useCase = chosen ?? useCases.data?.[0]?.name;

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
    <section className="space-y-3">
      <div className="flex items-center gap-2 text-sm">
        <label htmlFor="use-case" className="text-slate-600">
          Use case
        </label>
        <select
          id="use-case"
          className="rounded-md border border-slate-300 bg-white px-2 py-1"
          value={useCase ?? ""}
          onChange={(event) => {
            setChosen(event.target.value);
          }}
        >
          {useCases.data?.map(({ name }) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>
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
        className={`flex w-full flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-10 text-sm transition-colors ${
          dragging ? "border-blue-400 bg-blue-50" : "border-slate-300 bg-white hover:bg-slate-50"
        }`}
      >
        <span className="font-medium">
          {upload.isPending ? "Uploading…" : "Drop documents here or click to choose"}
        </span>
        <span className="mt-1 text-slate-500">PDF, TXT or EML, up to 10 MB</span>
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
      {useCases.error && <ErrorMessage error={useCases.error} />}
    </section>
  );
}
