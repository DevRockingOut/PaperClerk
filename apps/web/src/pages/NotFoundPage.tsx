import { Link } from "react-router";

export function NotFoundPage() {
  return (
    <div className="text-sm">
      Page not found.{" "}
      <Link to="/" className="text-blue-700 hover:underline">
        Back to the inbox
      </Link>
    </div>
  );
}
