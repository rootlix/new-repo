import { env } from '../../config/env.js';
import { db } from '../../db/client.js';
import { id } from '../../shared/ids.js';

export async function sendOrderConfirmation(orderId: string, attempt: number) {
  const existing = await db
    .selectFrom('email_logs')
    .selectAll()
    .where('order_id', '=', orderId)
    .where('status', '=', 'sent')
    .executeTakeFirst();
  if (existing) return { skipped: true };

  const order = await db
    .selectFrom('orders')
    .selectAll()
    .where('id', '=', orderId)
    .executeTakeFirst();
  if (!order) return { skipped: true };

  const items = await db
    .selectFrom('order_items')
    .selectAll()
    .where('order_id', '=', orderId)
    .execute();

  const subject = `Order confirmation ${order.id}`;
  const body = [
    `Hello ${order.customer_name},`,
    `Order ${order.id}`,
    `Total: ${order.payable_minor} ${order.currency} (minor units)`,
    `Items: ${items.map((i) => `${i.product_name} x${i.quantity}`).join(', ')}`,
    'Simulated Fieldkit mailer output.',
  ].join('\n');

  if (env.EMAIL_SIMULATE_FAILURE_RATE > 0 && Math.random() < env.EMAIL_SIMULATE_FAILURE_RATE) {
    await db
      .insertInto('email_logs')
      .values({
        id: id('em'),
        order_id: orderId,
        to_email: order.customer_email,
        subject,
        body,
        status: 'failed',
        attempt,
        error: 'Simulated transient email failure',
        created_at: new Date(),
      })
      .execute();
    throw new Error('Simulated transient email failure');
  }

  console.log(`[mailer] to=${order.customer_email} ${subject}`);
  await db
    .insertInto('email_logs')
    .values({
      id: id('em'),
      order_id: orderId,
      to_email: order.customer_email,
      subject,
      body,
      status: 'sent',
      attempt,
      error: null,
      created_at: new Date(),
    })
    .execute();
  return { skipped: false };
}

export function emailBackoffMs(attemptAfterFailure: number): number {
  const table = [30_000, 120_000, 600_000, 1_800_000];
  return table[Math.min(attemptAfterFailure - 1, table.length - 1)] ?? 1_800_000;
}
