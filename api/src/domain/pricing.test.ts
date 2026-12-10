import { describe, expect, it } from 'vitest';
import { percentOfMinor, vatFromNetMinor } from './money.js';
import {
  assertStock,
  availableActions,
  calculatePricing,
  lineEligible,
} from './pricing.js';

describe('fieldkit domain', () => {
  it('prices with VAT and category coupons', () => {
    expect(percentOfMinor(10000, 10)).toBe(1000);
    expect(vatFromNetMinor(9000, 2000)).toBe(1800);

    const pricing = calculatePricing({
      vatRateBps: 2000,
      coupon: { code: 'F', discountPercentage: 10, category: 'furniture' },
      lines: [
        {
          productId: '1',
          productName: 'Chair',
          productCategory: 'furniture',
          quantity: 1,
          unitPriceMinor: 10000,
        },
        {
          productId: '2',
          productName: 'Phone',
          productCategory: 'electronics',
          quantity: 1,
          unitPriceMinor: 20000,
        },
      ],
    });
    expect(pricing.discountTotalMinor).toBe(1000);
    expect(pricing.lines[1].lineDiscountMinor).toBe(0);
  });

  it('validates stock and actions', () => {
    expect(() =>
      assertStock({ inStock: 0, allowOversell: false, quantity: 1 }),
    ).toThrow('INSUFFICIENT_STOCK');
    expect(lineEligible('furniture', null)).toBe(true);
    expect(
      availableActions({
        status: 'paid',
        paymentStatus: 'paid',
        expiresAt: new Date(),
      }),
    ).toEqual(['request_refund']);
  });
});
