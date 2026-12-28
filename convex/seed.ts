import { internalMutation } from "./_generated/server";

// Optional demo data so the public page has something to show before real
// neighbors sign up:  npx convex run seed:demo
export const demo = internalMutation({
  args: {},
  handler: async (ctx) => {
    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk", (q) => q.eq("clerkId", "seed-demo-owner"))
      .unique();
    if (existing) return "already seeded";

    const ownerId = await ctx.db.insert("users", {
      clerkId: "seed-demo-owner",
      displayName: "Demo Neighbor",
      role: "user",
      trustedLender: true,
    });
    const tools = [
      ["Cordless drill", "power tools", "Good", "18V drill/driver with two batteries."],
      ["Extension ladder", "other", "Good", "6 m aluminium ladder."],
      ["Garden hose reel", "garden", "Fair", "30 m hose on a reel."],
      ["Stand mixer", "kitchen", "Like new", "5 L bowl, whisk and dough hook included."],
      ["Four-person tent", "camping", "Good", "Waterproof, footprint included."],
      ["Pressure washer", "cleaning", "Good", "140 bar, patio attachment included."],
    ] as const;
    for (const [name, category, condition, description] of tools) {
      await ctx.db.insert("tools", {
        ownerId,
        name,
        category,
        condition,
        description,
        removed: false,
      });
    }
    return "seeded";
  },
});
