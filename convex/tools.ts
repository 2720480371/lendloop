import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireUser } from "./lib/auth";
import { CATEGORIES } from "./schema";

async function isOnLoan(ctx: QueryCtx, toolId: Id<"tools">): Promise<boolean> {
  const active = await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) =>
      q.eq("toolId", toolId).eq("status", "active"),
    )
    .first();
  return active !== null;
}

function validateToolFields(name: string, category: string) {
  if (!name.trim()) throw new Error("Tool name is required");
  if (!(CATEGORIES as readonly string[]).includes(category)) {
    throw new Error(`Category must be one of: ${CATEGORIES.join(", ")}`);
  }
}

// Public, unauthenticated. Deliberately returns name + category only:
// no owner, no description, nothing that identifies a neighbor.
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db.query("tools").collect();
    const available: { name: string; category: string }[] = [];
    for (const tool of tools) {
      if (tool.removed) continue;
      if (await isOnLoan(ctx, tool._id)) continue;
      available.push({ name: tool.name, category: tool.category });
    }
    return available;
  },
});

// Authenticated browse view, optionally filtered by category.
export const listAll = query({
  args: { category: v.optional(v.string()) },
  handler: async (ctx, { category }) => {
    const me = await requireUser(ctx);
    const tools = category
      ? await ctx.db
          .query("tools")
          .withIndex("by_category", (q) => q.eq("category", category))
          .collect()
      : await ctx.db.query("tools").collect();

    const result = [];
    for (const tool of tools) {
      if (tool.removed) continue;
      const owner = await ctx.db.get(tool.ownerId);
      result.push({
        ...tool,
        available: !(await isOnLoan(ctx, tool._id)),
        ownerName: owner?.displayName ?? "Neighbor",
        ownerTrusted: owner?.trustedLender ?? false,
        isMine: tool.ownerId === me._id,
      });
    }
    return result;
  },
});

export const myListings = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
      .collect();
    const result = [];
    for (const tool of tools) {
      if (tool.removed) continue;
      result.push({ ...tool, available: !(await isOnLoan(ctx, tool._id)) });
    }
    return result;
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    category: v.string(),
    condition: v.string(),
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    validateToolFields(args.name, args.category);
    return await ctx.db.insert("tools", {
      ownerId: me._id,
      name: args.name.trim(),
      category: args.category,
      condition: args.condition.trim(),
      description: args.description.trim().slice(0, 500),
      removed: false,
    });
  },
});

export const update = mutation({
  args: {
    toolId: v.id("tools"),
    name: v.string(),
    category: v.string(),
    condition: v.string(),
    description: v.string(),
  },
  handler: async (ctx, { toolId, ...fields }) => {
    const me = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removed) throw new Error("Tool not found");
    if (tool.ownerId !== me._id) throw new Error("You can only edit your own listings");
    validateToolFields(fields.name, fields.category);
    await ctx.db.patch(toolId, {
      name: fields.name.trim(),
      category: fields.category,
      condition: fields.condition.trim(),
      description: fields.description.trim().slice(0, 500),
    });
  },
});

// Owner can remove their own listing; admin can remove any listing.
export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const me = await requireUser(ctx);
    const tool: Doc<"tools"> | null = await ctx.db.get(toolId);
    if (!tool) throw new Error("Tool not found");
    if (tool.ownerId !== me._id && me.role !== "admin") {
      throw new Error("You can only remove your own listings");
    }
    await ctx.db.patch(toolId, { removed: true });
  },
});
