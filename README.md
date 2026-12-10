# Fieldkit Checkout

Small Fastify + Kysely app: wizard checkout, durable expiry, email job, refunds. One Postgres, in-process poller.

## Run

```bash
docker compose up -d
cd api && cp .env.example .env && npm i
npm run db:migrate && npm run db:seed && npm run dev
cd ../web && npm i && npm run dev
```

API `http://localhost:3000` · Web `http://localhost:5173`

UI: pick → bag → identify wizard; tickets + receipt routes.  
Buyers: `priya.shah@example.com`, `cian.doyle@example.ie`. Codes: `pk-15`, `TIMBER18`.

Routes: `/api/stock`, `/api/buyers/lookup`, `/api/runs` (+ `/card`, `/undo-payment`).

## Docs

[Architecture](./docs/architecture.md) · [Assumptions](./docs/assumptions.md) · [Production](./docs/production-readiness.md)
