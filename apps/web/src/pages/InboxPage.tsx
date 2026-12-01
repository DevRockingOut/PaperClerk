import { Link } from "react-router";
import { useDocuments } from "../api/hooks";
import { ErrorMessage } from "../components/ErrorMessage";
import { StatusBadge } from "../components/StatusBadge";
import { UploadArea } from "../components/UploadArea";
import { formatConfidence, formatDateTime } from "../lib/format";

export function InboxPage() {
  const documents = useDocuments();

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">Inbox</h1>
      <UploadArea />
      {documents.error && <ErrorMessage error={documents.error} />}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="px-4 py-2 font-medium">Document</th>
              <th className="px-4 py-2 font-medium">Use case</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="px-4 py-2 text-right font-medium">Confidence</th>
              <th className="px-4 py-2 font-medium">Uploaded</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {documents.data?.map((document) => (
              <tr key={document.id} className="hover:bg-slate-50">
                <td className="px-4 py-2">
                  <Link
                    to={`/documents/${document.id}`}
                    className="font-medium text-blue-700 hover:underline"
                  >
                    {document.filename}
                  </Link>
                </td>
                <td className="px-4 py-2 text-slate-600">{document.useCase}</td>
                <td className="px-4 py-2">
                  <StatusBadge status={document.status} />
                </td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {formatConfidence(document.confidence)}
                </td>
                <td className="px-4 py-2 text-slate-600">{formatDateTime(document.createdAt)}</td>
              </tr>
            ))}
            {documents.data?.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  No documents yet. Upload one above.
                </td>
              </tr>
            )}
            {documents.isPending && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  Loading…
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
