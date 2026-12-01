import { execSync } from "node:child_process";
import { resolve } from "node:path";
import { TEST_DATABASE_URL } from "./test-db";

/** Brings the test database up to the latest migration, creating it if needed. */
export default function setup(): void {
  execSync("prisma migrate deploy", {
    cwd: resolve(import.meta.dirname, ".."),
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: "inherit",
  });
}
