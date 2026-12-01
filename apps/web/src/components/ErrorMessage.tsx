import { CircleAlert } from "lucide-react";

export function ErrorMessage({ error }: { error: unknown }) {
  const message = error instanceof Error ? error.message : String(error);
  return (
    <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
      <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
      {/* pre-line: a "\n" in the message starts a new line. */}
      <span className="whitespace-pre-line">{message}</span>
    </div>
  );
}
