import { percentOfMinor, vatFromNetMinor } from './money.js';

export type Category = 'furniture' | 'electronics';

export type LineInput = {
  productId: string;
  productName: string;
  productCategory: Category | null;
  quantity: number;
  unitPriceMinor: number;
};

export type CouponInput = {
  code: string;
  discountPercentage: number;
  category: Category | null;
};

export function getUnitPrice(
  currency: 'GBP' | 'EUR',
  gbpMinor: number | null,
  eurMinor: number | null,
): number | null {
  return currency === 'GBP' ? gbpMinor : eurMinor;
}

export function lineEligible(
  lineCategory: Category | null,
  couponCategory: Category | null,
): boolean {
  return couponCategory === null || lineCategory === couponCategory;
}

export function calculatePricing(params: {
  lines: LineInput[];
  vatRateBps: number;
  coupon?: CouponInput | null;
}) {
  const coupon = params.coupon ?? null;
  if (coupon) {
    const ok = params.lines.some(
      (l) =>
        lineEligible(l.productCategory, coupon.category) &&
        l.unitPriceMinor * l.quantity > 0,
    );
    if (!ok) throw new Error('COUPON_NO_ELIGIBLE_LINES');
  }

  const lines = params.lines.map((line) => {
    const lineNetMinor = line.unitPriceMinor * line.quantity;
    const eligible = !!coupon && lineEligible(line.productCategory, coupon.category);
    const lineDiscountMinor = eligible
      ? percentOfMinor(lineNetMinor, coupon!.discountPercentage)
      : 0;
    const discountedNetMinor = lineNetMinor - lineDiscountMinor;
    const lineVatMinor = vatFromNetMinor(discountedNetMinor, params.vatRateBps);
    return {
      ...line,
      lineNetMinor,
      lineDiscountMinor,
      discountedNetMinor,
      lineVatMinor,
      lineGrossMinor: discountedNetMinor + lineVatMinor,
    };
  });

  return {
    lines,
    itemsNetMinor: lines.reduce((s, l) => s + l.lineNetMinor, 0),
    discountTotalMinor: lines.reduce((s, l) => s + l.lineDiscountMinor, 0),
    netAfterDiscountMinor: lines.reduce((s, l) => s + l.discountedNetMinor, 0),
    taxTotalMinor: lines.reduce((s, l) => s + l.lineVatMinor, 0),
    payableMinor: lines.reduce((s, l) => s + l.lineGrossMinor, 0),
    vatRateBps: params.vatRateBps,
    couponCode: coupon?.code ?? null,
    couponPercent: coupon?.discountPercentage ?? null,
  };
}

export function vatBps(country: 'GB' | 'IE'): number {
  return country === 'GB' ? 2000 : 2300;
}

export function availableActions(params: {
  status: string;
  paymentStatus: string;
  expiresAt: Date;
  now?: Date;
}) {
  const now = params.now ?? new Date();
  if (
    params.status === 'awaiting_payment' &&
    params.paymentStatus === 'pending' &&
    now < params.expiresAt
  ) {
    return ['simulate_payment_success', 'simulate_payment_failure'] as const;
  }
  if (params.status === 'paid' && params.paymentStatus === 'paid') {
    return ['request_refund'] as const;
  }
  return [] as const;
}

export function assertStock(input: {
  inStock: number;
  allowOversell: boolean;
  quantity: number;
}) {
  if (!Number.isInteger(input.quantity) || input.quantity < 1) {
    throw new Error('INVALID_QUANTITY');
  }
  if (input.inStock >= input.quantity || input.allowOversell) return;
  throw new Error('INSUFFICIENT_STOCK');
}
