import { sql } from 'kysely';
import { env } from '../config/env.js';
import { db } from '../db/client.js';
import { emailBackoffMs, sendOrderConfirmation } from '../modules/notifications/mailer.js';
import { enqueueJob, expireDueOrders } from '../modules/orders/orders.service.js';

export function startPoller() {
  const tick = async () => {
    try {
      // Direct durable expiry sweep (independent of browser)
      const expired = await expireDueOrders();
      if (expired > 0) console.log(`[poller] expired ${expired} order(s)`);

      const claimed = await db.transaction().execute(async (trx) => {
        const rows = await sql<{ id: string }>`
          SELECT id FROM jobs
          WHERE status = 'pending' AND run_at <= NOW()
          ORDER BY run_at ASC
          FOR UPDATE SKIP LOCKED
          LIMIT 10
        `.execute(trx);

        const jobs = [];
        for (const row of rows.rows) {
          const updated = await trx
            .updateTable('jobs')
            .set({ status: 'processing', updated_at: new Date() })
            .where('id', '=', row.id)
            .where('status', '=', 'pending')
            .returningAll()
            .executeTakeFirst();
          if (updated) jobs.push(updated);
        }
        return jobs;
      });

      for (const job of claimed) {
        try {
          if (job.type === 'send_confirmation_email') {
            const payload = job.payload as { orderId?: string };
            await sendOrderConfirmation(String(payload.orderId), job.attempts + 1);
          } else if (job.type === 'expire_orders_sweep') {
            await expireDueOrders();
            // Recurring sweep: keep pending instead of completing once
            await db
              .updateTable('jobs')
              .set({
                status: 'pending',
                run_at: new Date(Date.now() + 30_000),
                updated_at: new Date(),
                last_error: null,
              })
              .where('id', '=', job.id)
              .execute();
            continue;
          }

          await db
            .updateTable('jobs')
            .set({ status: 'completed', updated_at: new Date(), last_error: null })
            .where('id', '=', job.id)
            .execute();
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          const attempts = job.attempts + 1;
          const dead = attempts >= job.max_attempts;
          const backoff =
            job.type === 'send_confirmation_email'
              ? emailBackoffMs(attempts)
              : 5_000 * attempts;
          await db
            .updateTable('jobs')
            .set({
              attempts,
              last_error: message,
              status: dead ? 'dead' : 'pending',
              run_at: dead ? job.run_at : new Date(Date.now() + backoff),
              updated_at: new Date(),
            })
            .where('id', '=', job.id)
            .execute();
          console.error(`[poller] job ${job.id} failed: ${message}`);
        }
      }
    } catch (error) {
      console.error('[poller] tick failed', error);
    }
  };

  void tick();
  return setInterval(() => void tick(), env.JOB_POLL_INTERVAL_MS);
}

export async function ensureSweepJob() {
  await enqueueJob(db, {
    type: 'expire_orders_sweep',
    runAt: new Date(),
    dedupeKey: 'expire_orders_sweep',
    maxAttempts: 100000,
  });
}
