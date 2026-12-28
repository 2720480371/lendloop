import { SignIn } from "@clerk/nextjs";
import { isConfigured } from "@/lib/config";

export default function SignInPage() {
  return (
    <main>
      <h1>LendLoop</h1>
      <p className="tagline">Borrow what you need. Lend what you don&apos;t.</p>
      {isConfigured ? (
        <SignIn forceRedirectUrl="/dashboard" />
      ) : (
        <p className="muted">Sign-in is not configured yet — see the README.</p>
      )}
    </main>
  );
}
