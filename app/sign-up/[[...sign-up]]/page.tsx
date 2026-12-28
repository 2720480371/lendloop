import { SignUp } from "@clerk/nextjs";
import { isConfigured } from "@/lib/config";

export default function SignUpPage() {
  return (
    <main>
      <h1>LendLoop</h1>
      <p className="tagline">Borrow what you need. Lend what you don&apos;t.</p>
      {isConfigured ? (
        <SignUp forceRedirectUrl="/dashboard" />
      ) : (
        <p className="muted">Sign-up is not configured yet — see the README.</p>
      )}
    </main>
  );
}
