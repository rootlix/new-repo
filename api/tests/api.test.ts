import { execSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { pool } from '../src/db/client.js';
import { sendOrderConfirmation } from '../src/modules/notifications/mailer.js';
import { expireDueOrders } from '../src/modules/orders/orders.service.js';
import { db } from '../src/db/client.js';

describe('fieldkit runs API', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    execSync('npx tsx src/db/seed.ts', { cwd: process.cwd(), stdio: 'inherit' });
    app = await buildApp({ startPoller: false });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  async function sku() {
    const res = await app.inject({ method: 'GET', url: '/api/stock' });
    return res.json().stock[0].id as string;
  }

  it('rejects unknown buyer', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/runs',
      payload: {
        buyerEmail: 'nope@example.com',
        picks: [{ sku: await sku(), qty: 1 }],
      },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error).toBe('CUSTOMER_NOT_FOUND');
  });

  it('opens run, fails card, pays with email job, rejects duplicate, undoes payment', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/runs',
      payload: {
        buyerEmail: 'priya.shah@example.com',
        picks: [{ sku: await sku(), qty: 1 }],
        code: 'pk-15',
      },
    });
    expect(created.statusCode).toBe(201);
    const orderId = created.json().id as string;
    expect(created.json().discountTotalMinor).toBeGreaterThan(0);

    const failed = await app.inject({
      method: 'POST',
      url: `/api/runs/${orderId}/card`,
      payload: { result: 'fail' },
    });
    expect(failed.statusCode).toBe(201);
    expect(failed.json().paymentStatus).toBe('pending');

    const paid = await app.inject({
      method: 'POST',
      url: `/api/runs/${orderId}/card`,
      payload: { result: 'pass' },
    });
    expect(paid.statusCode).toBe(201);
    expect(paid.json().paymentStatus).toBe('paid');

    const job = await db
      .selectFrom('jobs')
      .selectAll()
      .where('dedupe_key', '=', `email:${orderId}`)
      .executeTakeFirst();
    expect(job).toBeTruthy();

    const dup = await app.inject({
      method: 'POST',
      url: `/api/runs/${orderId}/card`,
      payload: { result: 'pass' },
    });
    expect(dup.statusCode).toBe(409);

    const refunded = await app.inject({
      method: 'POST',
      url: `/api/runs/${orderId}/undo-payment`,
    });
    expect(refunded.statusCode).toBe(201);
    expect(refunded.json().paymentStatus).toBe('refunded');
  });

  it('expires unpaid runs and restores stock', async () => {
    const products = await app.inject({ method: 'GET', url: '/api/stock' });
    const product = products
      .json()
      .stock.find(
        (p: { allowSellingWhenOutOfStock: boolean; inStock: number }) =>
          !p.allowSellingWhenOutOfStock && p.inStock >= 1,
      );
    const before = product.inStock as number;

    const created = await app.inject({
      method: 'POST',
      url: '/api/runs',
      payload: {
        buyerEmail: 'cian.doyle@example.ie',
        picks: [{ sku: product.id, qty: 1 }],
      },
    });
    expect(created.statusCode).toBe(201);

    await db
      .updateTable('orders')
      .set({ expires_at: new Date(Date.now() - 1000) })
      .where('id', '=', created.json().id)
      .execute();

    const count = await expireDueOrders();
    expect(count).toBeGreaterThanOrEqual(1);

    const afterOrder = await app.inject({
      method: 'GET',
      url: `/api/runs/${created.json().id}`,
    });
    expect(afterOrder.json().paymentStatus).toBe('expired');

    const afterProducts = await app.inject({ method: 'GET', url: '/api/stock' });
    const restored = afterProducts
      .json()
      .stock.find((p: { id: string }) => p.id === product.id);
    expect(restored.inStock).toBe(before);
  });

  it('sends confirmation email idempotently', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/runs',
      payload: {
        buyerEmail: 'priya.shah@example.com',
        picks: [{ sku: await sku(), qty: 1 }],
      },
    });
    await app.inject({
      method: 'POST',
      url: `/api/runs/${created.json().id}/card`,
      payload: { result: 'pass' },
    });

    await sendOrderConfirmation(created.json().id, 1);
    await sendOrderConfirmation(created.json().id, 2);
    const logs = await db
      .selectFrom('email_logs')
      .selectAll()
      .where('order_id', '=', created.json().id)
      .where('status', '=', 'sent')
      .execute();
    expect(logs).toHaveLength(1);
  });
});
