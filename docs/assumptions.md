# Fieldkit assumptions (short)

We filled gaps in the assessment like this:

| Topic | Call |
|---|---|
| VAT | GB 20%, IE 23% on discounted net |
| Money | integer minor units |
| Country / currency | taken from customer, stored on order |
| Coupons | optional; null category = all lines; consume on pay |
| Stock | hold on create; give back on expire; keep deducted after refund |
| Oversell SKUs | may go below zero |
| Pay fail | attempt logged; order still open |
| Email | after pay, via job; failures must not unroll payment |

## Scope cuts

No auth. No real PSP/mailer. Poller shares the API process locally. The wizard UI prioritises a clear path over a large page map.
