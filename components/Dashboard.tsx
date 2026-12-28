"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { CATEGORIES } from "@/lib/config";

type Tab = "browse" | "mine" | "requests" | "incoming" | "admin";

function useActionError(): [string, (fn: () => Promise<unknown>) => Promise<void>] {
  const [error, setError] = useState("");
  const run = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    }
  };
  return [error, run];
}

function ActivityList({
  activity,
}: {
  activity: { type: string; message: string; at: number }[];
}) {
  if (activity.length === 0) return null;
  return (
    <div className="small muted" style={{ marginTop: 8 }}>
      {activity.map((a, i) => (
        <div key={i}>
          {a.message} · {new Date(a.at).toLocaleString()}
        </div>
      ))}
    </div>
  );
}

export default function Dashboard() {
  const me = useQuery(api.users.me);
  const ensureUser = useMutation(api.users.ensureUser);
  const [tab, setTab] = useState<Tab>("browse");
  const [error, run] = useActionError();

  useEffect(() => {
    if (me === null) void ensureUser({});
  }, [me, ensureUser]);

  if (me === undefined || me === null) {
    return <p className="muted">Loading your dashboard…</p>;
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: "browse", label: "Browse tools" },
    { id: "mine", label: "My listings" },
    { id: "requests", label: "My requests" },
    { id: "incoming", label: "Incoming requests" },
    ...(me.role === "admin" ? [{ id: "admin" as Tab, label: "Admin" }] : []),
  ];

  return (
    <div>
      <div className="row" role="tablist" style={{ marginBottom: 20 }}>
        {tabs.map((t) => (
          <button
            key={t.id}
            className="tab"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      {tab === "browse" && <Browse run={run} />}
      {tab === "mine" && <MyListings run={run} />}
      {tab === "requests" && <MyRequests run={run} />}
      {tab === "incoming" && <Incoming run={run} />}
      {tab === "admin" && me.role === "admin" && <Admin run={run} />}
    </div>
  );
}

type Run = (fn: () => Promise<unknown>) => Promise<void>;

function Browse({ run }: { run: Run }) {
  const [category, setCategory] = useState<string>("");
  const tools = useQuery(api.tools.listAll, category ? { category } : {});
  const requestBorrow = useMutation(api.requests.create);
  const [dates, setDates] = useState<Record<string, { start: string; end: string }>>({});

  return (
    <div>
      <div className="field" style={{ maxWidth: 260 }}>
        <label htmlFor="category-filter">Category</label>
        <select
          id="category-filter"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {tools === undefined ? (
        <p className="muted">Loading tools…</p>
      ) : tools.length === 0 ? (
        <p className="muted">No tools in this category yet.</p>
      ) : (
        <div className="grid">
          {tools.map((tool) => {
            const d = dates[tool._id] ?? { start: "", end: "" };
            return (
              <div className="card" key={tool._id}>
                <div className="spread">
                  <h3>{tool.name}</h3>
                  <span className={`badge ${tool.available ? "ok" : "warn"}`}>
                    {tool.available ? "Available" : "On loan"}
                  </span>
                </div>
                <p className="small muted" style={{ margin: "4px 0" }}>
                  {tool.category} · {tool.condition} · lent by {tool.ownerName}
                  {tool.ownerTrusted ? " · Trusted Lender" : ""}
                </p>
                <p className="small">{tool.description}</p>
                {tool.isMine ? (
                  <p className="small muted">Your listing</p>
                ) : (
                  <form
                    onSubmit={(e: FormEvent) => {
                      e.preventDefault();
                      void run(() =>
                        requestBorrow({
                          toolId: tool._id,
                          startDate: d.start,
                          endDate: d.end,
                        }),
                      );
                    }}
                  >
                    <div className="form-grid">
                      <div className="field">
                        <label>From</label>
                        <input
                          type="date"
                          required
                          value={d.start}
                          onChange={(e) =>
                            setDates({ ...dates, [tool._id]: { ...d, start: e.target.value } })
                          }
                        />
                      </div>
                      <div className="field">
                        <label>Until</label>
                        <input
                          type="date"
                          required
                          value={d.end}
                          onChange={(e) =>
                            setDates({ ...dates, [tool._id]: { ...d, end: e.target.value } })
                          }
                        />
                      </div>
                    </div>
                    <button className="primary" type="submit">
                      Request to borrow
                    </button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function MyListings({ run }: { run: Run }) {
  const listings = useQuery(api.tools.myListings);
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const remove = useMutation(api.tools.remove);
  const [form, setForm] = useState({
    name: "",
    category: CATEGORIES[0] as string,
    condition: "",
    description: "",
  });
  const [editingId, setEditingId] = useState<Id<"tools"> | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (editingId) {
        await update({ toolId: editingId, ...form });
        setEditingId(null);
      } else {
        await create(form);
      }
      setForm({ name: "", category: CATEGORIES[0], condition: "", description: "" });
    });
  };

  return (
    <div className="stack">
      <form className="card" onSubmit={submit}>
        <h3 style={{ marginBottom: 12 }}>{editingId ? "Edit listing" : "List a tool"}</h3>
        <div className="form-grid">
          <div className="field">
            <label>Name</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Cordless drill"
            />
          </div>
          <div className="field">
            <label>Category</label>
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Condition</label>
            <input
              required
              value={form.condition}
              onChange={(e) => setForm({ ...form, condition: e.target.value })}
              placeholder="Good"
            />
          </div>
          <div className="field">
            <label>Short description</label>
            <input
              value={form.description}
              maxLength={500}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="18V, two batteries included"
            />
          </div>
        </div>
        <div className="row">
          <button className="primary" type="submit">
            {editingId ? "Save changes" : "List tool"}
          </button>
          {editingId && (
            <button type="button" onClick={() => setEditingId(null)}>
              Cancel
            </button>
          )}
        </div>
      </form>

      {listings === undefined ? (
        <p className="muted">Loading…</p>
      ) : listings.length === 0 ? (
        <p className="muted">You have not listed any tools yet.</p>
      ) : (
        listings.map((tool) => (
          <div className="card spread" key={tool._id}>
            <div>
              <h3>{tool.name}</h3>
              <p className="small muted" style={{ margin: 0 }}>
                {tool.category} · {tool.condition} ·{" "}
                {tool.available ? "Available" : "On loan"}
              </p>
              <p className="small">{tool.description}</p>
            </div>
            <div className="row">
              <button
                onClick={() => {
                  setEditingId(tool._id);
                  setForm({
                    name: tool.name,
                    category: tool.category,
                    condition: tool.condition,
                    description: tool.description,
                  });
                }}
              >
                Edit
              </button>
              <button
                className="danger"
                onClick={() => void run(() => remove({ toolId: tool._id }))}
              >
                Remove
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}

function MyRequests({ run }: { run: Run }) {
  const requests = useQuery(api.requests.myRequests);
  const loans = useQuery(api.loans.myLoans);
  const cancel = useMutation(api.requests.cancel);
  const markReturned = useMutation(api.loans.markReturned);

  return (
    <div className="stack">
      <h2 style={{ marginTop: 0 }}>Requests</h2>
      {requests === undefined ? (
        <p className="muted">Loading…</p>
      ) : requests.length === 0 ? (
        <p className="muted">No requests yet. Browse tools to borrow something.</p>
      ) : (
        requests.map((r) => (
          <div className="card spread" key={r._id}>
            <div>
              <h3>{r.toolName}</h3>
              <p className="small muted" style={{ margin: 0 }}>
                {r.startDate} → {r.endDate}
              </p>
            </div>
            <div className="row">
              <span className="badge">{r.status}</span>
              {r.status === "pending" && (
                <button
                  className="danger"
                  onClick={() => void run(() => cancel({ requestId: r._id }))}
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        ))
      )}

      <h2>Your loans</h2>
      {loans === undefined ? (
        <p className="muted">Loading…</p>
      ) : loans.length === 0 ? (
        <p className="muted">Nothing borrowed right now.</p>
      ) : (
        loans.map((loan) => (
          <div className="card" key={loan._id}>
            <div className="spread">
              <div>
                <h3>{loan.toolName}</h3>
                <p className="small muted" style={{ margin: 0 }}>
                  {loan.startDate} → {loan.endDate} · from {loan.lenderName}
                </p>
              </div>
              <div className="row">
                <span className={`badge ${loan.status === "active" ? "ok" : ""}`}>
                  {loan.status}
                </span>
                {loan.status === "active" && (
                  <button
                    onClick={() => void run(() => markReturned({ loanId: loan._id }))}
                  >
                    Mark returned
                  </button>
                )}
              </div>
            </div>
            <ActivityList activity={loan.automationActivity} />
          </div>
        ))
      )}
    </div>
  );
}

function Incoming({ run }: { run: Run }) {
  const requests = useQuery(api.requests.incoming);
  const loans = useQuery(api.loans.lentLoans);
  const approve = useMutation(api.requests.approve);
  const decline = useMutation(api.requests.decline);
  const markReturned = useMutation(api.loans.markReturned);

  return (
    <div className="stack">
      <h2 style={{ marginTop: 0 }}>Requests for your tools</h2>
      {requests === undefined ? (
        <p className="muted">Loading…</p>
      ) : requests.length === 0 ? (
        <p className="muted">No one has asked to borrow your tools yet.</p>
      ) : (
        requests.map((r) => (
          <div className="card spread" key={r._id}>
            <div>
              <h3>{r.toolName}</h3>
              <p className="small muted" style={{ margin: 0 }}>
                {r.borrowerName} · {r.startDate} → {r.endDate}
              </p>
            </div>
            <div className="row">
              <span className="badge">{r.status}</span>
              {r.status === "pending" && (
                <>
                  <button
                    className="primary"
                    onClick={() => void run(() => approve({ requestId: r._id }))}
                  >
                    Approve
                  </button>
                  <button
                    className="danger"
                    onClick={() => void run(() => decline({ requestId: r._id }))}
                  >
                    Decline
                  </button>
                </>
              )}
            </div>
          </div>
        ))
      )}

      <h2>Tools you have lent out</h2>
      {loans === undefined ? (
        <p className="muted">Loading…</p>
      ) : loans.length === 0 ? (
        <p className="muted">No loans yet.</p>
      ) : (
        loans.map((loan) => (
          <div className="card" key={loan._id}>
            <div className="spread">
              <div>
                <h3>{loan.toolName}</h3>
                <p className="small muted" style={{ margin: 0 }}>
                  {loan.startDate} → {loan.endDate} · to {loan.borrowerName}
                </p>
              </div>
              <div className="row">
                <span className={`badge ${loan.status === "active" ? "ok" : ""}`}>
                  {loan.status}
                </span>
                {loan.status === "active" && (
                  <button
                    onClick={() => void run(() => markReturned({ loanId: loan._id }))}
                  >
                    Mark returned
                  </button>
                )}
              </div>
            </div>
            <ActivityList activity={loan.automationActivity} />
          </div>
        ))
      )}
    </div>
  );
}

function Admin({ run }: { run: Run }) {
  const loans = useQuery(api.loans.adminListAll);
  const users = useQuery(api.loans.adminListUsers);
  const tools = useQuery(api.tools.listAll, {});
  const removeTool = useMutation(api.tools.remove);
  const setTrusted = useMutation(api.loans.adminSetTrustedLender);

  return (
    <div className="stack">
      <h2 style={{ marginTop: 0 }}>All loans</h2>
      {loans === undefined ? (
        <p className="muted">Loading…</p>
      ) : loans.length === 0 ? (
        <p className="muted">No loans yet.</p>
      ) : (
        loans.map((loan) => (
          <div className="card" key={loan._id}>
            <div className="spread">
              <div>
                <h3>{loan.toolName}</h3>
                <p className="small muted" style={{ margin: 0 }}>
                  {loan.lenderName} → {loan.borrowerName} · {loan.startDate} →{" "}
                  {loan.endDate}
                </p>
              </div>
              <span className="badge">{loan.status}</span>
            </div>
            <ActivityList activity={loan.automationActivity} />
          </div>
        ))
      )}

      <h2>Listings</h2>
      {tools === undefined ? (
        <p className="muted">Loading…</p>
      ) : (
        tools.map((tool) => (
          <div className="card spread" key={tool._id}>
            <div>
              <h3>{tool.name}</h3>
              <p className="small muted" style={{ margin: 0 }}>
                {tool.category} · lent by {tool.ownerName}
              </p>
            </div>
            <button
              className="danger"
              onClick={() => void run(() => removeTool({ toolId: tool._id }))}
            >
              Remove listing
            </button>
          </div>
        ))
      )}

      <h2>Neighbors</h2>
      {users === undefined ? (
        <p className="muted">Loading…</p>
      ) : (
        users.map((user) => (
          <div className="card spread" key={user._id}>
            <div>
              <h3>{user.displayName}</h3>
              <p className="small muted" style={{ margin: 0 }}>
                {user.role}
                {user.trustedLender ? " · Trusted Lender" : ""}
              </p>
            </div>
            <button
              onClick={() =>
                void run(() =>
                  setTrusted({ userId: user._id, trusted: !user.trustedLender }),
                )
              }
            >
              {user.trustedLender ? "Remove Trusted Lender" : "Mark Trusted Lender"}
            </button>
          </div>
        ))
      )}
    </div>
  );
}
