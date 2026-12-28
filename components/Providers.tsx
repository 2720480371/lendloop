"use client";

import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { ConvexReactClient } from "convex/react";
import { useMemo, type ReactNode } from "react";
import { clerkPublishableKey, convexUrl, isConfigured } from "@/lib/config";

export default function Providers({ children }: { children: ReactNode }) {
  const convex = useMemo(
    () => (isConfigured ? new ConvexReactClient(convexUrl!) : null),
    [],
  );

  if (!isConfigured || !convex) return <>{children}</>;

  return (
    <ClerkProvider publishableKey={clerkPublishableKey!}>
      <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
        {children}
      </ConvexProviderWithClerk>
    </ClerkProvider>
  );
}
