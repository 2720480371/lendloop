import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { requireAdmin, requireUser } from "./lib/auth";

async function decorate(ctx: QueryCtx, loans: Doc<"loans">[]) {
  const result = [];
  for (const loan of loans) {
    const tool = await ctx.db.get(loan.toolId);
    const borrower = await ctx.db.get(loan.borrowerId);
    const lender = await ctx.db.get(loan.lenderId);
    const events = await ctx.db
      .query("automationEvents")
      .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
      .collect();
    result.push({
      ...loan,
      toolName: tool?.name ?? "(removed tool)",
      borrowerName: borrower?.displayName ?? "Neighbor",
      lenderName: lender?.displayName ?? "Neighbor",
      // Most recent automation activity first (bonus requirement).
      automationActivity: events
        .reverse()
        .slice(0, 5)
        .map((e) => ({ type: e.type, message: e.message, at: e._creationTime })),
    });
  }
  return result;
}

export const myLoans = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const rows = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", me._id))
      .collect();
    return await decorate(ctx, rows.reverse());
  },
});

export const lentLoans = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const rows = await ctx.db
      .query("loans")
      .withIndex("by_lender", (q) => q.eq("lenderId", me._id))
      .collect();
    return await decorate(ctx, rows.reverse());
  },
});

// Either party to the loan can mark it returned; nobody else can.
export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const me = await requireUser(ctx);
    const loan = await ctx.db.get(loanId);
    if (!loan) throw new Error("Loan not found");
    if (loan.lenderId !== me._id && loan.borrowerId !== me._id) {
      throw new Error("Only the lender or borrower can mark this returned");
    }
    if (loan.status !== "active") throw new Error("Loan is not active");
    await ctx.db.patch(loanId, { status: "returned", returnedAt: Date.now() });
  },
});

// --- Admin ---

export const adminListAll = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const rows = await ctx.db.query("loans").collect();
    return await decorate(ctx, rows.reverse());
  },
});

export const adminSetTrustedLender = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, { userId, trusted }) => {
    await requireAdmin(ctx);
    await ctx.db.patch(userId, { trustedLender: trusted });
  },
});

export const adminListUsers = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const users = await ctx.db.query("users").collect();
    // Admin view still omits email addresses; names + flags are enough here.
    return users.map((u) => ({
      _id: u._id,
      displayName: u.displayName,
      role: u.role,
      trustedLender: u.trustedLender,
    }));
  },
});

// --- Called by the HTTP write-back route after HMAC verification ---
// Idempotent: replaying the same idempotencyKey is a no-op that reports
// duplicate=true, so n8n retries never create duplicate reminders.
export const recordReminder = internalMutation({
  args: {
    loanId: v.id("loans"),
    idempotencyKey: v.string(),
    remindedAt: v.number(),
    channel: v.string(),
  },
  handler: async (ctx, { loanId, idempotencyKey, remindedAt, channel }) => {
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_key", (q) => q.eq("idempotencyKey", idempotencyKey))
      .unique();
    if (existing) return { duplicate: true };

    const loan = await ctx.db.get(loanId);
    if (!loan) throw new Error("Loan not found");

    await ctx.db.insert("automationEvents", {
      loanId,
      type: "overdue_reminder",
      message: `Overdue reminder sent via ${channel}`,
      idempotencyKey,
    });
    await ctx.db.patch(loanId, { lastReminderAt: remindedAt });
    return { duplicate: false };
  },
});
