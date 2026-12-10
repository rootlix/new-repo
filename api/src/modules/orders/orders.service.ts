import { sql } from 'kysely';
import { env } from '../../config/env.js';
import { db, type Trx } from '../../db/client.js';
import {
  assertStock,
  calculatePricing,
  getUnitPrice,
  vatBps,
  type CouponInput,
} from '../../domain/pricing.js';
import { AppError } from '../../shared/errors.js';
import { id } from '../../shared/ids.js';
import { mapOrder } from './mapper.js';

async function loadOrderBundle(orderId: string) {
  const order = await db
    .selectFrom('orders')
    .selectAll()
    .where('id', '=', orderId)
    .executeTakeFirst();
  if (!order) return null;
  const items = await db
    .selectFrom('order_items')
    .selectAll()
    .where('order_id', '=', orderId)
    .execute();
  const attempts = await db
    .selectFrom('payment_attempts')
    .selectAll()
    .where('order_id', '=', orderId)
    .execute();
  const refunds = await db
    .selectFrom('refunds')
    .selectAll()
    .where('order_id', '=', orderId)
    .execute();
  return mapOrder(order, items, attempts, refunds);
}

export async function listProducts() {
  const rows = await db.selectFrom('products').selectAll().orderBy('name').execute();
  return rows.map((p) => ({
    id: p.id,
    name: p.name,
    shortDescription: p.short_description,
    inStock: p.in_stock,
    allowSellingWhenOutOfStock: p.allow_selling_when_out_of_stock,
    category: p.category,
    priceList: {
      gbpMinor: p.gbp_minor ?? undefined,
      eurMinor: p.eur_minor ?? undefined,
    },
  }));
}

export async function findCustomerByEmail(email: string) {
  const normalized = email.trim().toLowerCase();
  const customer = await db
    .selectFrom('customers')
    .selectAll()
    .where('email', '=', normalized)
    .executeTakeFirst();
  if (!customer) {
    throw new AppError('CUSTOMER_NOT_FOUND', `Customer "${normalized}" not found`, 404);
  }
  const coupons = await db
    .selectFrom('customer_coupons')
    .selectAll()
    .where('customer_id', '=', customer.id)
    .execute();
  return {
    id: customer.id,
    name: customer.name,
    email: customer.email,
    deliveryCountry: customer.delivery_country,
    orderCurrency: customer.order_currency,
    completedOrdersCount: customer.completed_orders_count,
    abandonedOrdersCount: customer.abandoned_orders_count,
    discountCoupons: coupons.map((c) => ({
      id: c.id,
      code: c.code,
      expired: c.expired || c.consumed_at !== null,
      discountPercentage: c.discount_percentage,
      category: c.category,
      consumed: c.consumed_at !== null,
    })),
  };
}

export async function listOrders() {
  const orders = await db
    .selectFrom('orders')
    .selectAll()
    .orderBy('created_at', 'desc')
    .execute();
  const result = [];
  for (const order of orders) {
    const bundle = await loadOrderBundle(order.id);
    if (bundle) result.push(bundle);
  }
  return result;
}

export async function getOrder(orderId: string) {
  const bundle = await loadOrderBundle(orderId);
  if (!bundle) throw new AppError('ORDER_NOT_FOUND', `Order ${orderId} not found`, 404);
  return bundle;
}

export async function createOrder(input: {
  email: string;
  items: Array<{ productId: string; quantity: number }>;
  couponCode?: string;
}) {
  const email = input.email.trim().toLowerCase();
  const customer = await db
    .selectFrom('customers')
    .selectAll()
    .where('email', '=', email)
    .executeTakeFirst();
  if (!customer) {
    throw new AppError('CUSTOMER_NOT_FOUND', `Customer "${email}" not found`, 404);
  }

  const qty = new Map<string, number>();
  for (const item of input.items) {
    qty.set(item.productId, (qty.get(item.productId) ?? 0) + item.quantity);
  }
  const merged = [...qty.entries()].map(([productId, quantity]) => ({ productId, quantity }));

  const orderId = await db.transaction().execute(async (trx) => {
    const products = await trx
      .selectFrom('products')
      .selectAll()
      .where(
        'id',
        'in',
        merged.map((m) => m.productId),
      )
      .execute();
    const productMap = new Map(products.map((p) => [p.id, p]));

    const lineInputs = merged.map((item) => {
      const product = productMap.get(item.productId);
      if (!product) {
        throw new AppError('PRODUCT_NOT_FOUND', `Product ${item.productId} not found`, 404);
      }
      const unit = getUnitPrice(
        customer.order_currency,
        product.gbp_minor,
        product.eur_minor,
      );
      if (unit === null) {
        throw new AppError(
          'PRICE_UNAVAILABLE',
          `Product "${product.name}" has no ${customer.order_currency} price`,
        );
      }
      try {
        assertStock({
          inStock: product.in_stock,
          allowOversell: product.allow_selling_when_out_of_stock,
          quantity: item.quantity,
        });
      } catch (error) {
        if (error instanceof Error && error.message === 'INSUFFICIENT_STOCK') {
          throw new AppError('INSUFFICIENT_STOCK', `Insufficient stock for ${product.name}`, 409);
        }
        throw new AppError('INVALID_QUANTITY', 'Quantity must be a positive integer');
      }
      return {
        productId: product.id,
        productName: product.name,
        productCategory: product.category,
        quantity: item.quantity,
        unitPriceMinor: unit,
        allowOversell: product.allow_selling_when_out_of_stock,
      };
    });

    let coupon: CouponInput | null = null;
    let couponId: string | null = null;
    if (input.couponCode) {
      const coupons = await trx
        .selectFrom('customer_coupons')
        .selectAll()
        .where('customer_id', '=', customer.id)
        .execute();
      const found = coupons.find(
        (c) => c.code.toUpperCase() === input.couponCode!.toUpperCase(),
      );
      if (!found) {
        throw new AppError('COUPON_NOT_FOUND', 'Coupon is not valid for this customer');
      }
      if (found.expired || found.consumed_at) {
        throw new AppError('COUPON_INELIGIBLE', 'Coupon is expired or already used');
      }
      coupon = {
        code: found.code,
        discountPercentage: found.discount_percentage,
        category: found.category,
      };
      couponId = found.id;
    }

    let pricing;
    try {
      pricing = calculatePricing({
        lines: lineInputs,
        vatRateBps: vatBps(customer.delivery_country),
        coupon,
      });
    } catch (error) {
      if (error instanceof Error && error.message === 'COUPON_NO_ELIGIBLE_LINES') {
        throw new AppError('COUPON_NO_ELIGIBLE_LINES', 'Coupon does not apply to order items');
      }
      throw error;
    }

    for (const line of lineInputs) {
      if (line.allowOversell) {
        await trx
          .updateTable('products')
          .set({ in_stock: sql`in_stock - ${line.quantity}` })
          .where('id', '=', line.productId)
          .execute();
      } else {
        const updated = await trx
          .updateTable('products')
          .set({ in_stock: sql`in_stock - ${line.quantity}` })
          .where('id', '=', line.productId)
          .where('in_stock', '>=', line.quantity)
          .executeTakeFirst();
        if (Number(updated.numUpdatedRows) !== 1) {
          throw new AppError('INSUFFICIENT_STOCK', `Insufficient stock for ${line.productId}`, 409);
        }
      }
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + env.PAYMENT_EXPIRY_MINUTES * 60_000);
    const newOrderId = id('ord');

    await trx
      .insertInto('orders')
      .values({
        id: newOrderId,
        customer_id: customer.id,
        customer_email: customer.email,
        customer_name: customer.name,
        delivery_country: customer.delivery_country,
        currency: customer.order_currency,
        status: 'awaiting_payment',
        payment_status: 'pending',
        vat_rate_bps: pricing.vatRateBps,
        items_net_minor: pricing.itemsNetMinor,
        discount_total_minor: pricing.discountTotalMinor,
        net_after_discount_minor: pricing.netAfterDiscountMinor,
        tax_total_minor: pricing.taxTotalMinor,
        payable_minor: pricing.payableMinor,
        coupon_code: pricing.couponCode,
        coupon_percent: pricing.couponPercent,
        coupon_id: couponId,
        expires_at: expiresAt,
        paid_at: null,
        cancelled_at: null,
        refunded_at: null,
        created_at: now,
        updated_at: now,
      })
      .execute();

    await trx
      .insertInto('order_items')
      .values(
        pricing.lines.map((line) => ({
          id: id('oi'),
          order_id: newOrderId,
          product_id: line.productId,
          product_name: line.productName,
          product_category: line.productCategory,
          quantity: line.quantity,
          unit_price_minor: line.unitPriceMinor,
          line_net_minor: line.lineNetMinor,
          line_discount_minor: line.lineDiscountMinor,
          discounted_net_minor: line.discountedNetMinor,
          line_vat_minor: line.lineVatMinor,
          line_gross_minor: line.lineGrossMinor,
          created_at: now,
        })),
      )
      .execute();

    return newOrderId;
  });

  return getOrder(orderId);
}

export async function simulatePayment(orderId: string, outcome: 'success' | 'failure') {
  if (outcome === 'failure') {
    await db.transaction().execute(async (trx) => {
      const order = await trx
        .selectFrom('orders')
        .selectAll()
        .where('id', '=', orderId)
        .executeTakeFirst();
      if (!order) throw new AppError('ORDER_NOT_FOUND', `Order ${orderId} not found`, 404);
      assertPayable(order);
      await trx
        .insertInto('payment_attempts')
        .values({ id: id('pa'), order_id: orderId, outcome: 'failure', created_at: new Date() })
        .execute();
    });
    return getOrder(orderId);
  }

  await db.transaction().execute(async (trx) => {
    const order = await trx
      .selectFrom('orders')
      .selectAll()
      .where('id', '=', orderId)
      .executeTakeFirst();
    if (!order) throw new AppError('ORDER_NOT_FOUND', `Order ${orderId} not found`, 404);
    if (order.payment_status === 'paid' && order.status === 'paid') {
      throw new AppError('PAYMENT_ALREADY_COMPLETED', 'Order is already paid', 409);
    }
    assertPayable(order);

    const now = new Date();
    if (order.coupon_id) {
      const claimed = await trx
        .updateTable('customer_coupons')
        .set({ consumed_at: now })
        .where('id', '=', order.coupon_id)
        .where('consumed_at', 'is', null)
        .where('expired', '=', false)
        .executeTakeFirst();
      if (Number(claimed.numUpdatedRows) !== 1) {
        throw new AppError('COUPON_ALREADY_CONSUMED', 'Coupon already consumed', 409);
      }
    }

    const updated = await trx
      .updateTable('orders')
      .set({
        status: 'paid',
        payment_status: 'paid',
        paid_at: now,
        updated_at: now,
      })
      .where('id', '=', orderId)
      .where('status', '=', 'awaiting_payment')
      .where('payment_status', '=', 'pending')
      .where('expires_at', '>', now)
      .executeTakeFirst();
    if (Number(updated.numUpdatedRows) !== 1) {
      throw new AppError('ORDER_NOT_PAYABLE', 'Order is not payable in its current state', 409);
    }

    await trx
      .insertInto('payment_attempts')
      .values({ id: id('pa'), order_id: orderId, outcome: 'success', created_at: now })
      .execute();

    await trx
      .updateTable('customers')
      .set({
        completed_orders_count: sql`completed_orders_count + 1`,
        updated_at: now,
      })
      .where('id', '=', order.customer_id)
      .execute();

    await enqueueJob(trx, {
      type: 'send_confirmation_email',
      payload: { orderId },
      runAt: now,
      dedupeKey: `email:${orderId}`,
    });
  });

  return getOrder(orderId);
}

export async function requestRefund(orderId: string) {
  await db.transaction().execute(async (trx) => {
    const order = await trx
      .selectFrom('orders')
      .selectAll()
      .where('id', '=', orderId)
      .executeTakeFirst();
    if (!order) throw new AppError('ORDER_NOT_FOUND', `Order ${orderId} not found`, 404);
    if (order.status === 'refunded' || order.payment_status === 'refunded') {
      throw new AppError('REFUND_ALREADY_COMPLETED', 'Order already refunded', 409);
    }
    if (order.status !== 'paid' || order.payment_status !== 'paid') {
      throw new AppError('ORDER_NOT_REFUNDABLE', 'Only paid orders can be refunded', 409);
    }

    const now = new Date();
    const updated = await trx
      .updateTable('orders')
      .set({
        status: 'refunded',
        payment_status: 'refunded',
        refunded_at: now,
        updated_at: now,
      })
      .where('id', '=', orderId)
      .where('status', '=', 'paid')
      .where('payment_status', '=', 'paid')
      .executeTakeFirst();
    if (Number(updated.numUpdatedRows) !== 1) {
      throw new AppError('REFUND_CONFLICT', 'Unable to refund order', 409);
    }

    await trx
      .insertInto('refunds')
      .values({
        id: id('rf'),
        order_id: orderId,
        amount_minor: order.payable_minor,
        status: 'completed',
        created_at: now,
      })
      .execute();
  });

  return getOrder(orderId);
}

export async function expireDueOrders(): Promise<number> {
  const now = new Date();
  const due = await db
    .selectFrom('orders')
    .select(['id'])
    .where('status', '=', 'awaiting_payment')
    .where('payment_status', '=', 'pending')
    .where('expires_at', '<=', now)
    .limit(100)
    .execute();

  let count = 0;
  for (const row of due) {
    const expired = await expireOne(row.id);
    if (expired) count += 1;
  }
  return count;
}

async function expireOne(orderId: string): Promise<boolean> {
  return db.transaction().execute(async (trx) => {
    const now = new Date();
    const updated = await trx
      .updateTable('orders')
      .set({
        status: 'cancelled',
        payment_status: 'expired',
        cancelled_at: now,
        updated_at: now,
      })
      .where('id', '=', orderId)
      .where('status', '=', 'awaiting_payment')
      .where('payment_status', '=', 'pending')
      .where('expires_at', '<=', now)
      .executeTakeFirst();
    if (Number(updated.numUpdatedRows) !== 1) return false;

    const items = await trx
      .selectFrom('order_items')
      .selectAll()
      .where('order_id', '=', orderId)
      .execute();
    for (const item of items) {
      await trx
        .updateTable('products')
        .set({ in_stock: sql`in_stock + ${item.quantity}` })
        .where('id', '=', item.product_id)
        .execute();
    }

    const order = await trx
      .selectFrom('orders')
      .select(['customer_id'])
      .where('id', '=', orderId)
      .executeTakeFirstOrThrow();

    await trx
      .updateTable('customers')
      .set({
        abandoned_orders_count: sql`abandoned_orders_count + 1`,
        updated_at: now,
      })
      .where('id', '=', order.customer_id)
      .execute();

    return true;
  });
}

function assertPayable(order: {
  status: string;
  payment_status: string;
  expires_at: Date;
}) {
  const now = new Date();
  if (
    order.payment_status !== 'pending' ||
    order.status !== 'awaiting_payment' ||
    now >= order.expires_at
  ) {
    throw new AppError('ORDER_NOT_PAYABLE', 'Order is not payable in its current state', 409);
  }
}

export async function enqueueJob(
  trx: Trx | typeof db,
  input: {
    type: 'send_confirmation_email' | 'expire_orders_sweep';
    payload?: Record<string, unknown>;
    runAt: Date;
    dedupeKey?: string;
    maxAttempts?: number;
  },
) {
  if (input.dedupeKey) {
    const existing = await trx
      .selectFrom('jobs')
      .selectAll()
      .where('dedupe_key', '=', input.dedupeKey)
      .executeTakeFirst();
    if (existing) return existing;
  }

  return trx
    .insertInto('jobs')
    .values({
      id: id('job'),
      type: input.type,
      payload: input.payload ?? {},
      run_at: input.runAt,
      attempts: 0,
      max_attempts: input.maxAttempts ?? 5,
      status: 'pending',
      last_error: null,
      dedupe_key: input.dedupeKey ?? null,
      created_at: new Date(),
      updated_at: new Date(),
    })
    .returningAll()
    .executeTakeFirstOrThrow();
}
