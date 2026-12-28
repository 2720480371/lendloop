"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";

// Read-only public list: the Convex query itself only returns name +
// category, so nothing about owners can leak through this component.
export default function PublicTools() {
  const tools = useQuery(api.tools.listPublic);

  if (tools === undefined) return <p className="muted">Loading tools…</p>;
  if (tools.length === 0) {
    return <p className="muted">No tools are available right now. Check back soon.</p>;
  }
  return (
    <div className="grid">
      {tools.map((tool, i) => (
        <div className="card" key={`${tool.name}-${i}`}>
          <h3>{tool.name}</h3>
          <span className="badge">{tool.category}</span>
        </div>
      ))}
    </div>
  );
}
