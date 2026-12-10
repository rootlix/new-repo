import { availableActions } from '../../domain/pricing.js';
import type {
  OrderStatus,
  PaymentStatus,
  Currency,
  DeliveryCountry,
  Category,
} from '../../db/types.js';

export function mapOrder(
  order: {
    id: string;
    customer_id: string;
    customer_email: string;
    customer_name: string;
    delivery_country: DeliveryCountry;
    currency: Currency;
    status: OrderStatus;
    payment_status: PaymentStatus;
    vat_rate_bps: number;
    items_net_minor: number;
    discount_total_minor: number;
    net_after_discount_minor: number;
    tax_total_minor: number;
    payable_minor: number;
    coupon_code: string | null;
    coupon_percent: number | null;
    expires_at: Date;
    paid_at: Date | null;
    cancelled_at: Date | null;
    refunded_at: Date | null;
    created_at: Date;
    updated_at: Date;
  },
  items: Array<{
    id: string;
    product_id: string;
    product_name: string;
    product_category: Category | null;
    quantity: number;
    unit_price_minor: number;
    line_net_minor: number;
    line_discount_minor: number;
    discounted_net_minor: number;
    line_vat_minor: number;
    line_gross_minor: number;
  }>,
  attempts: Array<{ id: string; outcome: 'success' | 'failure'; created_at: Date }> = [],
  refunds: Array<{
    id: string;
    amount_minor: number;
    status: 'completed';
    created_at: Date;
  }> = [],
) {
  return {
    id: order.id,
    customerId: order.customer_id,
    customerEmail: order.customer_email,
    customerName: order.customer_name,
    deliveryCountry: order.delivery_country,
    currency: order.currency,
    status: order.status,
    paymentStatus: order.payment_status,
    vatRateBps: order.vat_rate_bps,
    itemsNetMinor: order.items_net_minor,
    discountTotalMinor: order.discount_total_minor,
    netAfterDiscountMinor: order.net_after_discount_minor,
    taxTotalMinor: order.tax_total_minor,
    payableMinor: order.payable_minor,
    couponCode: order.coupon_code,
    couponPercent: order.coupon_percent,
    expiresAt: order.expires_at.toISOString(),
    paidAt: order.paid_at?.toISOString() ?? null,
    cancelledAt: order.cancelled_at?.toISOString() ?? null,
    refundedAt: order.refunded_at?.toISOString() ?? null,
    createdAt: order.created_at.toISOString(),
    updatedAt: order.updated_at.toISOString(),
    items: items.map((item) => ({
      id: item.id,
      productId: item.product_id,
      productName: item.product_name,
      productCategory: item.product_category,
      quantity: item.quantity,
      unitPriceMinor: item.unit_price_minor,
      lineNetMinor: item.line_net_minor,
      lineDiscountMinor: item.line_discount_minor,
      discountedNetMinor: item.discounted_net_minor,
      lineVatMinor: item.line_vat_minor,
      lineGrossMinor: item.line_gross_minor,
    })),
    paymentAttempts: attempts.map((a) => ({
      id: a.id,
      outcome: a.outcome,
      createdAt: a.created_at.toISOString(),
    })),
    refunds: refunds.map((r) => ({
      id: r.id,
      amountMinor: r.amount_minor,
      status: r.status,
      createdAt: r.created_at.toISOString(),
    })),
    availableActions: availableActions({
      status: order.status,
      paymentStatus: order.payment_status,
      expiresAt: order.expires_at,
    }),
  };
}
