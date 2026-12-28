import { v } from "convex/values";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { signPayload } from "./lib/hmac";

// Minimal payload: ids, tool name, status, dates. No email addresses or
// other contact details leave Convex; n8n logs a mock notification in this
// take-home, and a production version would resolve contact details at
// send time inside the trusted boundary.
export const requestPayload = internalQuery({
  args: { requestId: v.id("requests"), event: v.string() },
  handler: async (ctx, { requestId, event }) => {
    const request = await ctx.db.get(requestId);
    if (!request) return null;
    const tool = await ctx.db.get(request.toolId);
    const notifyUserId =
      event === "request_created" ? request.lenderId : request.borrowerId;
    const notifyUser = await ctx.db.get(notifyUserId);
    const loan = await ctx.db
      .query("loans")
      .withIndex("by_request", (q) => q.eq("requestId", requestId))
      .unique();
    return {
      loanId: loan?._id,
      event,
      requestId: request._id,
      toolName: tool?.name ?? "(removed tool)",
      status: request.status,
      startDate: request.startDate,
      endDate: request.endDate,
      notifyUserId,
      notifyDisplayName: notifyUser?.displayName ?? "Neighbor",
      // Deterministic per event+request so n8n can dedupe retries.
      idempotencyKey: `${event}:${request._id}`,
    };
  },
});

export const recordEvent = internalMutation({
  args: {
    requestId: v.optional(v.id("requests")),
    loanId: v.optional(v.id("loans")),
    type: v.string(),
    message: v.string(),
    idempotencyKey: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_key", (q) => q.eq("idempotencyKey", args.idempotencyKey))
      .unique();
    if (existing) return { duplicate: true };
    await ctx.db.insert("automationEvents", args);
    return { duplicate: false };
  },
});

// Convex -> n8n webhook. Signed with HMAC-SHA256 over `${timestamp}.${body}`.
// Retries with backoff; a final failure is recorded as an automation event
// so it is visible in the app instead of failing silently.
export const notifyRequest = internalAction({
  args: { requestId: v.id("requests"), event: v.string() },
  handler: async (ctx, { requestId, event }) => {
    const payload = await ctx.runQuery(internal.webhooks.requestPayload, {
      requestId,
      event,
    });
    if (!payload) return;

    const { loanId, ...wirePayload } = payload;

    const url = process.env.N8N_WEBHOOK_URL;
    const secret = process.env.WEBHOOK_SHARED_SECRET;
    if (!url || !secret) {
      await ctx.runMutation(internal.webhooks.recordEvent, {
        requestId,
        loanId,
        type: "notification_skipped",
        message: "n8n webhook not configured (N8N_WEBHOOK_URL / WEBHOOK_SHARED_SECRET)",
        idempotencyKey: `${payload.idempotencyKey}:skipped`,
      });
      return;
    }

    const body = JSON.stringify(wirePayload);
    let lastError = "";
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const timestamp = String(Date.now());
        const signature = await signPayload(secret, timestamp, body);
        const res = await fetch(url, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-lendloop-timestamp": timestamp,
            "x-lendloop-signature": signature,
            "x-lendloop-idempotency-key": payload.idempotencyKey,
          },
          body,
        });
        if (res.ok) {
          await ctx.runMutation(internal.webhooks.recordEvent, {
            requestId,
            loanId,
            type: "notification_sent",
            message: `Notification sent to ${payload.notifyDisplayName} (${event})`,
            idempotencyKey: `${payload.idempotencyKey}:sent`,
          });
          return;
        }
        lastError = `HTTP ${res.status}`;
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
      }
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, attempt * 1000));
      }
    }

    await ctx.runMutation(internal.webhooks.recordEvent, {
      requestId,
      loanId,
      type: "notification_failed",
      message: `Notification failed after 3 attempts: ${lastError}`,
      idempotencyKey: `${payload.idempotencyKey}:failed:${Date.now()}`,
    });
  },
});
