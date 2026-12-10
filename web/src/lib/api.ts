export type Product = {
  id: string
  name: string
  shortDescription: string
  inStock: number
  allowSellingWhenOutOfStock: boolean
  category: 'furniture' | 'electronics' | null
  priceList: { gbpMinor?: number; eurMinor?: number }
}

export type Customer = {
  id: string
  name: string
  email: string
  deliveryCountry: 'GB' | 'IE'
  orderCurrency: 'GBP' | 'EUR'
  discountCoupons: Array<{
    id: string
    code: string
    expired: boolean
    discountPercentage: number
    category: 'furniture' | 'electronics' | null
    consumed: boolean
  }>
}

export type Order = {
  id: string
  customerEmail: string
  customerName: string
  deliveryCountry: 'GB' | 'IE'
  currency: 'GBP' | 'EUR'
  status: string
  paymentStatus: string
  vatRateBps: number
  discountTotalMinor: number
  taxTotalMinor: number
  payableMinor: number
  couponCode: string | null
  couponPercent: number | null
  expiresAt: string
  createdAt: string
  items: Array<{
    id: string
    productName: string
    quantity: number
    lineDiscountMinor: number
    lineVatMinor: number
    lineGrossMinor: number
  }>
  paymentAttempts?: Array<{
    id: string
    outcome: 'success' | 'failure'
    createdAt: string
  }>
  availableActions: string[]
}

export class ApiError extends Error {
  statusCode: number
  code: string
  constructor(statusCode: number, code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.statusCode = statusCode
    this.code = code
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  })
  if (!res.ok) {
    let body: { error?: string; code?: string; detail?: string; message?: string } = {}
    try {
      body = await res.json()
    } catch {
      // ignore
    }
    throw new ApiError(
      res.status,
      body.error ?? body.code ?? 'HTTP_ERROR',
      body.detail ?? body.message ?? res.statusText,
    )
  }
  return res.json() as Promise<T>
}

export const api = {
  getProducts: async () => {
    const payload = await call<{ stock: Product[] }>('/api/stock')
    return payload.stock
  },
  getCustomerByEmail: (email: string) =>
    call<Customer>(`/api/buyers/lookup?email=${encodeURIComponent(email)}`),
  getOrders: async () => {
    const payload = await call<{ runs: Order[] }>('/api/runs')
    return payload.runs
  },
  getOrder: (id: string) => call<Order>(`/api/runs/${id}`),
  createOrder: (body: {
    email: string
    items: Array<{ productId: string; quantity: number }>
    couponCode?: string
  }) =>
    call<Order>('/api/runs', {
      method: 'POST',
      body: JSON.stringify({
        buyerEmail: body.email,
        picks: body.items.map((item) => ({
          sku: item.productId,
          qty: item.quantity,
        })),
        code: body.couponCode,
      }),
    }),
  simulatePayment: (id: string, outcome: 'success' | 'failure') =>
    call<Order>(`/api/runs/${id}/card`, {
      method: 'POST',
      body: JSON.stringify({ result: outcome === 'success' ? 'pass' : 'fail' }),
    }),
  refundOrder: (id: string) =>
    call<Order>(`/api/runs/${id}/undo-payment`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),
}

export function formatMoney(minor: number, currency: 'GBP' | 'EUR') {
  return new Intl.NumberFormat(currency === 'GBP' ? 'en-GB' : 'en-IE', {
    style: 'currency',
    currency,
  }).format(minor / 100)
}
