import Link from "next/link";
import { SignInButton, SignedIn, SignedOut, UserButton } from "@clerk/nextjs";
import PublicTools from "@/components/PublicTools";
import { isConfigured } from "@/lib/config";

export default function Home() {
  return (
    <main>
      <div className="spread">
        <div>
          <h1>LendLoop</h1>
          <p className="tagline">Borrow what you need. Lend what you don&apos;t.</p>
        </div>
        {isConfigured && (
          <>
            <SignedIn>
              <UserButton />
            </SignedIn>
          </>
        )}
      </div>

      {isConfigured ? (
        <>
          <div className="row" style={{ marginBottom: 28 }}>
            <SignedOut>
              <SignInButton mode="modal" forceRedirectUrl="/dashboard">
                <button className="primary">Sign in to lend or borrow</button>
              </SignInButton>
            </SignedOut>
            <SignedIn>
              <Link className="button primary" href="/dashboard">
                Go to your dashboard
              </Link>
            </SignedIn>
          </div>

          <h2>Available in the neighborhood</h2>
          <PublicTools />
        </>
      ) : (
        <div className="notice">
          <h3>Almost ready</h3>
          <p className="muted" style={{ margin: 0 }}>
            LendLoop needs Clerk and Convex credentials before sign-in and the
            live tool list switch on. Copy <code>.env.example</code> to{" "}
            <code>.env.local</code>, fill in the keys, and restart — setup
            steps are in the README.
          </p>
        </div>
      )}
    </main>
  );
}
