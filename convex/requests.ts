import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireUser } from "./lib/auth";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function validateDates(startDate: string, endDate: string) {
  if (!DATE_RE.test(startDate) || !DATE_RE.test(endDate)) {
    throw new Error("Dates must be YYYY-MM-DD");
  }
  if (endDate < startDate) throw new Error("End date is before start date");
}

export const create = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
  },
  handler: async (ctx, { toolId, startDate, endDate }) => {
    const me = await requireUser(ctx);
    validateDates(startDate, endDate);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removed) throw new Error("Tool not found");
    if (tool.ownerId === me._id) throw new Error("You cannot borrow your own tool");

    // Reject ranges that overlap an active loan for this tool.
    const activeLoans = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) =>
        q.eq("toolId", toolId).eq("status", "active"),
      )
      .collect();
    for (const loan of activeLoans) {
      if (startDate <= loan.endDate && endDate >= loan.startDate) {
        throw new Error("Tool is already on loan for part of that range");
      }
    }

    const requestId = await ctx.db.insert("requests", {
      toolId,
      borrowerId: me._id,
      lenderId: tool.ownerId,
      startDate,
      endDate,
      status: "pending",
    });

    await ctx.scheduler.runAfter(0, internal.webhooks.notifyRequest, {
      requestId,
      event: "request_created",
    });
    return requestId;
  },
});

async function withToolName<T extends { toolId: import("./_generated/dataModel").Id<"tools"> }>(
  ctx: import("./_generated/server").QueryCtx,
  rows: T[],
) {
  const result = [];
  for (const row of rows) {
    const tool = await ctx.db.get(row.toolId);
    result.push({ ...row, toolName: tool?.name ?? "(removed tool)" });
  }
  return result;
}

export const myRequests = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const rows = await ctx.db
      .query("requests")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", me._id))
      .collect();
    return await withToolName(ctx, rows.reverse());
  },
});

export const incoming = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const rows = await ctx.db
      .query("requests")
      .withIndex("by_lender", (q) => q.eq("lenderId", me._id))
      .collect();
    const result = [];
    for (const row of rows.reverse()) {
      const tool = await ctx.db.get(row.toolId);
      const borrower = await ctx.db.get(row.borrowerId);
      result.push({
        ...row,
        toolName: tool?.name ?? "(removed tool)",
        borrowerName: borrower?.displayName ?? "Neighbor",
      });
    }
    return result;
  },
});

// Only the lender (tool owner) can approve; approval creates the loan.
export const approve = mutation({
  args: { requestId: v.id("requests") },
  handler: async (ctx, { requestId }) => {
    const me = await requireUser(ctx);
    const request = await ctx.db.get(requestId);
    if (!request) throw new Error("Request not found");
    if (request.lenderId !== me._id) throw new Error("Only the lender can approve");
    if (request.status !== "pending") throw new Error("Request is not pending");

    await ctx.db.patch(requestId, { status: "approved" });
    const loanId = await ctx.db.insert("loans", {
      requestId,
      toolId: request.toolId,
      borrowerId: request.borrowerId,
      lenderId: request.lenderId,
      startDate: request.startDate,
      endDate: request.endDate,
      status: "active",
    });

    await ctx.scheduler.runAfter(0, internal.webhooks.notifyRequest, {
      requestId,
      event: "request_approved",
    });
    return loanId;
  },
});

export const decline = mutation({
  args: { requestId: v.id("requests") },
  handler: async (ctx, { requestId }) => {
    const me = await requireUser(ctx);
    const request = await ctx.db.get(requestId);
    if (!request) throw new Error("Request not found");
    if (request.lenderId !== me._id) throw new Error("Only the lender can decline");
    if (request.status !== "pending") throw new Error("Request is not pending");

    await ctx.db.patch(requestId, { status: "declined" });
    await ctx.scheduler.runAfter(0, internal.webhooks.notifyRequest, {
      requestId,
      event: "request_declined",
    });
  },
});

export const cancel = mutation({
  args: { requestId: v.id("requests") },
  handler: async (ctx, { requestId }) => {
    const me = await requireUser(ctx);
    const request = await ctx.db.get(requestId);
    if (!request) throw new Error("Request not found");
    if (request.borrowerId !== me._id) throw new Error("Only the borrower can cancel");
    if (request.status !== "pending") throw new Error("Request is not pending");
    await ctx.db.patch(requestId, { status: "cancelled" });
  },
});
