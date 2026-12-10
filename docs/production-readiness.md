# Fieldkit — production gap list

Fieldkit is intentionally minimal. To run it for real customers you would still need:

**Runtime**  
- Poller process split from the HTTP server  
- Horizontal replicas behind a load balancer  
- Health checks that verify DB connectivity (not only process up)

**Data**  
- Hosted Postgres with backups  
- Migration job in CI/CD before traffic shifts  

**Integrations**  
- Real card acquirer (drop the simulate routes or guard them)  
- Real transactional email  
- Optional: warehouse stock sync if inventory leaves this DB  

**Security & ops**  
- AuthN/Z  
- PII handling / retention policy for customer emails on orders  
- Structured logs + traces  
- Dashboards for failed email jobs and expired-order rates  

Until those exist, treat this repo as an assessment demo with durable local behaviour around pay, expiry, and refunds.
