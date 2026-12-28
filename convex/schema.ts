import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const CATEGORIES = [
  "power tools",
  "garden",
  "kitchen",
  "camping",
  "cleaning",
  "other",
] as const;

export default defineSchema({
  users: defineTable({
    clerkId: v.string(),
    displayName: v.string(),
    email: v.optional(v.string()),
    role: v.union(v.literal("admin"), v.literal("user")),
    trustedLender: v.boolean(),
  }).index("by_clerk", ["clerkId"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category: v.string(),
    condition: v.string(),
    description: v.string(),
    removed: v.boolean(),
  })
    .index("by_owner", ["ownerId"])
    .index("by_category", ["category"]),

  requests: defineTable({
    toolId: v.id("tools"),
    borrowerId: v.id("users"),
    lenderId: v.id("users"),
    startDate: v.string(), // YYYY-MM-DD
    endDate: v.string(), // YYYY-MM-DD
    status: v.union(
      v.literal("pending"),
      v.literal("approved"),
      v.literal("declined"),
      v.literal("cancelled"),
    ),
  })
    .index("by_borrower", ["borrowerId"])
    .index("by_lender", ["lenderId"])
    .index("by_tool", ["toolId"]),

  loans: defineTable({
    requestId: v.id("requests"),
    toolId: v.id("tools"),
    borrowerId: v.id("users"),
    lenderId: v.id("users"),
    startDate: v.string(),
    endDate: v.string(),
    status: v.union(v.literal("active"), v.literal("returned")),
    returnedAt: v.optional(v.number()),
    lastReminderAt: v.optional(v.number()),
  })
    .index("by_request", ["requestId"])
    .index("by_borrower", ["borrowerId"])
    .index("by_lender", ["lenderId"])
    .index("by_tool_status", ["toolId", "status"])
    .index("by_status_end", ["status", "endDate"]),

  // Audit trail for automation: notifications sent/failed, reminders.
  // idempotencyKey makes webhook/write-back retries safe to replay.
  automationEvents: defineTable({
    loanId: v.optional(v.id("loans")),
    requestId: v.optional(v.id("requests")),
    type: v.string(), // e.g. "notification_sent", "notification_failed", "overdue_reminder"
    message: v.string(),
    idempotencyKey: v.string(),
  })
    .index("by_loan", ["loanId"])
    .index("by_request", ["requestId"])
    .index("by_key", ["idempotencyKey"]),
});
