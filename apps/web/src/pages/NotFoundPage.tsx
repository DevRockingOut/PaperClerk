import { FileQuestion } from "lucide-react";
import { Link } from "react-router";
import { Card, EmptyState } from "../components/ui";

export function NotFoundPage() {
  return (
    <Card>
      <EmptyState
        icon={FileQuestion}
        title="Page not found"
        action={
          <Link
            to="/"
            className="rounded-lg border border-line-strong bg-surface px-3.5 py-1.5 text-sm font-medium hover:bg-well"
          >
            Back to the inbox
          </Link>
        }
      />
    </Card>
  );
}
