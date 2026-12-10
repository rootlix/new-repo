# Fieldkit architecture sketch

Fieldkit deliberately stays small: **Fastify + Kysely + one poller**.

```mermaid
sequenceDiagram
  participant UI as Wizard UI
  participant API as Fastify
  participant DB as Postgres
  participant P as Poller

  UI->>API: POST /api/runs
  API->>DB: TX reserve stock + insert order
  API-->>UI: awaiting_payment

  UI->>API: POST /api/runs/:id/card (pass)
  API->>DB: TX mark paid + insert email job
  API-->>UI: paid (HTTP returns before email)


  loop every few seconds
    P->>DB: expireDueOrders() by expires_at
    P->>DB: claim jobs SKIP LOCKED
    P->>P: send mail / retry with backoff
  end
```

## Pieces

1. **Wizard SPA** — pick → bag → identify on `/`; tickets + receipt are separate routes.
2. **Fastify app** — thin handlers; Zod at the edge; order logic in services.
3. **Kysely** — typed queries; migrations are plain SQL files under `api/src/db/migrations`.
4. **Poller** — started from `onReady`. First it expires due unpaid orders directly from `expires_at`, then it drains the `jobs` table (mainly confirmation email).

## What is simulated

- Card payments (success/failure endpoints)
- Email delivery (log rows + console)
- Refund settlement (status flip + refund row; no PSP)

## What would change for production

Separate the poller process, add auth, swap simulated mail/pay for vendors, and put Postgres behind a pooler with backups. The expiry model can stay: durable `expires_at` plus a sweeper does not require Redis.
