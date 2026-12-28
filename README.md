# LendLoop

Borrow what you need. Lend what you don't.

A neighborhood tool-lending board: neighbors list tools, request to borrow
them for a date range, approve or decline requests, and mark loans returned.
Request notifications and daily overdue reminders are automated with n8n.

Built with Next.js (App Router), Clerk, Convex, n8n, and TypeScript.

## What it does

- **Public page** — LendLoop name and tagline, a read-only list of available
  tools (name and category only, no owner details), and a
  "Sign in to lend or borrow" button wired to Clerk.
- **Signed in** — list a tool (name, category, condition, short
  description); browse all tools with availability, filterable by category;
  request to borrow for a date range; approve/decline requests on your own
  tools; mark loans returned. Views: Browse, My listings, My requests
  (including your loans), Incoming requests (including tools you lent out).
- **Roles** — `admin` can remove any listing, view all loans, and mark a
  lender as "Trusted Lender". Regular users can only create/edit/delete
  their own listings and act on requests/loans they are part of. Every rule
  is enforced inside the Convex functions (identity + ownership/role checks),
  not just by hiding buttons in the UI.
- **Automation activity** — notifications and reminders are recorded as
  automation events and shown on each loan (e.g. "Overdue reminder sent via
  n8n-mock-log · <date>").

## Architecture

```
Browser ── Next.js (App Router, TypeScript)
              │  Clerk: sign-in, session, JWT (template "convex")
              ▼
           Convex ── schema, queries/mutations (RBAC), HTTP actions
              │  ▲
   signed     │  │  signed GET /overdue-loans
   webhook    ▼  │  signed POST /reminder-writeback
           n8n (self-hosted, Docker)
              ├─ request-notifications workflow
              ├─ overdue-reminders workflow (daily schedule)
              └─ error-handler workflow
```

- `convex/schema.ts` — `users`, `tools`, `requests`, `loans`,
  `automationEvents` (audit trail + idempotency keys).
- `convex/tools.ts`, `convex/requests.ts`, `convex/loans.ts` — all
  authorization lives here. Approving a request creates the loan.
- `convex/webhooks.ts` — Convex → n8n notification action (scheduled from
  the mutation, retries 3× with backoff, records success/failure as an
  automation event so failures are visible in the app).
- `convex/http.ts` — n8n → Convex HTTP actions for the overdue list and the
  reminder write-back.
- `n8n/*.json` — exported workflows, importable as-is. No secrets inside:
  they read `LENDLOOP_WEBHOOK_SECRET` and `CONVEX_HTTP_URL` from the n8n
  environment.

## Local setup

Prerequisites: Node 20+, Docker (for n8n), a free Clerk account, a free
Convex account.

1. **Install and configure env**

   ```bash
   npm install
   cp .env.example .env.local
   ```

2. **Clerk** — create an application, put the publishable/secret keys in
   `.env.local`. In the Clerk dashboard, create a JWT template named
   `convex` (Convex provides a preset). Note the issuer domain
   (`https://<your-app>.clerk.accounts.dev`).

3. **Convex** — start the dev deployment (this also generates
   `convex/_generated` and prints your deployment URL):

   ```bash
   npx convex dev
   ```

   Put the deployment URL in `.env.local` as `NEXT_PUBLIC_CONVEX_URL`, then
   set the server-side env vars on the deployment:

   ```bash
   npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<your-app>.clerk.accounts.dev
   npx convex env set ADMIN_EMAILS you@example.com
   npx convex env set WEBHOOK_SHARED_SECRET <a long random string>
   npx convex env set N8N_WEBHOOK_URL http://localhost:5678/webhook/lendloop-request
   ```

   `ADMIN_EMAILS` (comma-separated) is how the first admin is bootstrapped:
   when that person signs in, their Convex user record gets `role: "admin"`.
   Everyone else starts as `user`.

   Optional demo data so the public page is not empty:

   ```bash
   npx convex run seed:demo
   ```

4. **n8n** — put the same shared secret and your Convex HTTP base URL
   (`https://<deployment>.convex.site`) in `.env`, then:

   ```bash
   docker compose up -d
   ```

   Open http://localhost:5678, import the three files in `n8n/`
   (Workflows → Import from file), then:
   - activate **LendLoop - Request notifications** and
     **LendLoop - Daily overdue reminders**;
   - in each workflow's settings, set the error workflow to
     **LendLoop - Error handler** so failed runs alert instead of failing
     silently (exported JSON cannot reference another workflow's ID, which
     is why this one step is manual).

   Note on reachability: Convex Cloud cannot call `localhost`. For an
   end-to-end local test, expose n8n with a tunnel (e.g. `ngrok http 5678`)
   and set `N8N_WEBHOOK_URL` to the tunnel URL; or run a local Convex
   backend. Without it, notifications are recorded in-app as
   `notification_skipped`/`notification_failed` rather than disappearing.

5. **Run the app**

   ```bash
   npm run dev
   ```

   http://localhost:3000. Without credentials the app still renders and
   explains what is missing instead of crashing.

### Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `.env.local` | Clerk browser key |
| `CLERK_SECRET_KEY` | `.env.local` | Clerk server key |
| `NEXT_PUBLIC_CONVEX_URL` | `.env.local` | Convex deployment URL |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex deployment | Validates Clerk JWTs |
| `ADMIN_EMAILS` | Convex deployment | Bootstraps admin role |
| `N8N_WEBHOOK_URL` | Convex deployment | Where request notifications go |
| `WEBHOOK_SHARED_SECRET` | Convex deployment | HMAC secret (Convex side) |
| `LENDLOOP_WEBHOOK_SECRET` | n8n environment | Same secret (n8n side) |
| `CONVEX_HTTP_URL` | n8n environment | `https://<deployment>.convex.site` |

## Security and data-minimization decisions

- **Authorization in the backend.** Every Convex query/mutation resolves the
  caller from the Clerk JWT and checks ownership/role before reading or
  writing. The public query returns only `name` + `category` for available
  tools — owner identity cannot leak through it, even by calling the API
  directly. Admin user lists omit email addresses.
- **Minimal webhook payloads.** Convex → n8n notifications carry ids, tool
  name, status, dates, and the recipient's display name — no email or
  contact details. The overdue list is similarly minimal. A production
  version would resolve contact details at send time inside the trusted
  boundary.
- **Signed both directions.** Both Convex → n8n and n8n → Convex requests
  are HMAC-SHA256 signed over `${timestamp}.${body}` with a 5-minute
  freshness window and constant-time comparison, so captured requests can't
  be replayed. Unsigned or stale requests get `401`.
- **Secrets never in code or exports.** The shared secret lives in Convex
  deployment env and the n8n container environment. Exported workflow JSON
  references `$env.LENDLOOP_WEBHOOK_SECRET`; docker-compose enables
  `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` and `NODE_FUNCTION_ALLOW_BUILTIN=crypto`
  so Code nodes can sign/verify without pasted credentials.
- **Idempotent write-backs.** Reminder write-backs carry a deterministic
  idempotency key (`overdue:<loanId>:<date>`); Convex records each key once
  and reports `duplicate: true` on replay, so n8n's HTTP retries (3 tries)
  never create duplicate reminders. Notification events are deduplicated the
  same way.
- **Failures are visible.** Convex retries the notification webhook 3× and
  records `notification_failed` on the loan's activity feed if it still
  fails; n8n HTTP nodes retry, and the error-handler workflow alerts on any
  failed run.
- **Input validation.** Categories are allow-listed, dates must be
  `YYYY-MM-DD` with end ≥ start, borrowing your own tool is rejected, and
  requests overlapping an active loan are rejected.

## What I would change for production

- Real notification channels (email/Slack) with per-user preferences and
  contact details resolved at send time; replace the mock-log Code nodes.
- Host n8n behind HTTPS with a stable public webhook URL, set `WEBHOOK_URL`
  accordingly, and rotate the shared secret on a schedule (support two
  active secrets during rotation).
- Move from `ADMIN_EMAILS` bootstrap to an audited role-management flow;
  add an audit log for admin actions (listing removals, trusted-lender
  changes).
- Pagination/indexes for tool and loan lists as data grows; the public list
  currently scans tools and checks active loans per tool.
- Overdue handling beyond reminders: grace period, escalation to admins,
  and a dispute/return-confirmation step (both parties confirm return).
- Tests: unit tests for RBAC rules and HMAC verification, plus an
  end-to-end happy path (list → request → approve → return) in CI.
- Observability: structured logs, error tracking (e.g. Sentry), and alerts
  on `notification_failed` events rather than only in-app visibility.
