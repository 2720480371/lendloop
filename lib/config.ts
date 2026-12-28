// The app renders a graceful setup notice until real Clerk + Convex
// credentials are provided, instead of crashing on missing env vars.
export const clerkPublishableKey =
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
export const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;

export const isConfigured = Boolean(
  clerkPublishableKey &&
    !clerkPublishableKey.includes("replace_me") &&
    convexUrl &&
    !convexUrl.includes("replace-me"),
);

export const CATEGORIES = [
  "power tools",
  "garden",
  "kitchen",
  "camping",
  "cleaning",
  "other",
] as const;
