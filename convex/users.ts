import { mutation, query } from "./_generated/server";
import { requireUser } from "./lib/auth";

// Called once after sign-in to mirror the Clerk identity into Convex.
// Admin is bootstrapped from the ADMIN_EMAILS deployment env var
// (comma-separated); everyone else starts as a regular user. Role changes
// after that are a deliberate database operation, never client-driven.
export const ensureUser = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not signed in");

    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk", (q) => q.eq("clerkId", identity.subject))
      .unique();
    if (existing) return existing._id;

    const adminEmails = (process.env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    const email = identity.email?.toLowerCase();

    return await ctx.db.insert("users", {
      clerkId: identity.subject,
      displayName: identity.name ?? identity.nickname ?? "Neighbor",
      email: identity.email,
      role: email && adminEmails.includes(email) ? "admin" : "user",
      trustedLender: false,
    });
  },
});

export const me = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    return await ctx.db
      .query("users")
      .withIndex("by_clerk", (q) => q.eq("clerkId", identity.subject))
      .unique();
  },
});

// Re-exported so other modules share one guard implementation.
export { requireUser };
