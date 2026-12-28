import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import Dashboard from "@/components/Dashboard";
import { isConfigured } from "@/lib/config";

export default function DashboardPage() {
  return (
    <main>
      <div className="spread">
        <div>
          <h1>
            <Link href="/" style={{ color: "inherit", textDecoration: "none" }}>
              LendLoop
            </Link>
          </h1>
          <p className="tagline">Borrow what you need. Lend what you don&apos;t.</p>
        </div>
        {isConfigured && <UserButton />}
      </div>
      {isConfigured ? (
        <Dashboard />
      ) : (
        <div className="notice">
          <h3>Sign-in is not configured yet</h3>
          <p className="muted" style={{ margin: 0 }}>
            Add Clerk and Convex credentials to <code>.env.local</code> (see{" "}
            <code>.env.example</code> and the README), then restart the dev
            server.
          </p>
        </div>
      )}
    </main>
  );
}
