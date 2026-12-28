import { httpRouter } from "convex/server";
import { httpAction, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { verifyPayload } from "./lib/hmac";

const http = httpRouter();

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export const overdueLoans = internalQuery({
  args: {},
  handler: async (ctx) => {
    const today = new Date().toISOString().slice(0, 10);
    const active = await ctx.db
      .query("loans")
      .withIndex("by_status_end", (q) => q.eq("status", "active"))
      .collect();
    const overdue = [];
    for (const loan of active) {
      if (loan.endDate >= today) continue;
      const tool = await ctx.db.get(loan.toolId);
      const borrower = await ctx.db.get(loan.borrowerId);
      const daysOverdue = Math.floor(
        (Date.parse(today) - Date.parse(loan.endDate)) / 86_400_000,
      );
      // Only what the reminder workflow needs. No email/contact details.
      overdue.push({
        loanId: loan._id,
        toolName: tool?.name ?? "(removed tool)",
        borrowerId: loan.borrowerId,
        borrowerDisplayName: borrower?.displayName ?? "Neighbor",
        endDate: loan.endDate,
        daysOverdue,
        lastReminderAt: loan.lastReminderAt ?? null,
      });
    }
    return overdue;
  },
});

// n8n -> Convex, both routes HMAC-verified with the shared secret.
// GET signs `${timestamp}.GET /overdue-loans`; POST signs `${timestamp}.${body}`.
http.route({
  path: "/overdue-loans",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.WEBHOOK_SHARED_SECRET;
    if (!secret) return json({ error: "webhook secret not configured" }, 500);
    const ok = await verifyPayload(
      secret,
      request.headers.get("x-lendloop-timestamp"),
      request.headers.get("x-lendloop-signature"),
      "GET /overdue-loans",
    );
    if (!ok) return json({ error: "invalid signature" }, 401);
    const loans = await ctx.runQuery(internal.http.overdueLoans, {});
    return json({ loans });
  }),
});

http.route({
  path: "/reminder-writeback",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.WEBHOOK_SHARED_SECRET;
    if (!secret) return json({ error: "webhook secret not configured" }, 500);
    const body = await request.text();
    const ok = await verifyPayload(
      secret,
      request.headers.get("x-lendloop-timestamp"),
      request.headers.get("x-lendloop-signature"),
      body,
    );
    if (!ok) return json({ error: "invalid signature" }, 401);

    let parsed: {
      loanId?: string;
      idempotencyKey?: string;
      remindedAt?: number;
      channel?: string;
    };
    try {
      parsed = JSON.parse(body);
    } catch {
      return json({ error: "invalid JSON" }, 400);
    }
    if (!parsed.loanId || !parsed.idempotencyKey) {
      return json({ error: "loanId and idempotencyKey are required" }, 400);
    }

    const result = await ctx.runMutation(internal.loans.recordReminder, {
      loanId: parsed.loanId as never,
      idempotencyKey: parsed.idempotencyKey,
      remindedAt: parsed.remindedAt ?? Date.now(),
      channel: parsed.channel ?? "n8n",
    });
    return json({ ok: true, duplicate: result.duplicate });
  }),
});

export default http;
