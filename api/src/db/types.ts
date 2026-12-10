export type DeliveryCountry = 'GB' | 'IE';
export type Currency = 'GBP' | 'EUR';
export type Category = 'furniture' | 'electronics';
export type OrderStatus = 'awaiting_payment' | 'paid' | 'cancelled' | 'refunded';
export type PaymentStatus = 'pending' | 'paid' | 'expired' | 'refunded';
export type JobStatus = 'pending' | 'processing' | 'completed' | 'dead';
export type JobType =
  | 'send_confirmation_email'
  | 'expire_orders_sweep';

export interface Database {
  customers: {
    id: string;
    name: string;
    email: string;
    delivery_country: DeliveryCountry;
    order_currency: Currency;
    completed_orders_count: number;
    abandoned_orders_count: number;
    created_at: Date;
    updated_at: Date;
  };
  customer_coupons: {
    id: string;
    customer_id: string;
    code: string;
    expired: boolean;
    discount_percentage: number;
    category: Category | null;
    consumed_at: Date | null;
    created_at: Date;
  };
  products: {
    id: string;
    name: string;
    short_description: string;
    in_stock: number;
    allow_selling_when_out_of_stock: boolean;
    category: Category | null;
    gbp_minor: number | null;
    eur_minor: number | null;
    created_at: Date;
  };
  orders: {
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
    coupon_id: string | null;
    expires_at: Date;
    paid_at: Date | null;
    cancelled_at: Date | null;
    refunded_at: Date | null;
    created_at: Date;
    updated_at: Date;
  };
  order_items: {
    id: string;
    order_id: string;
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
    created_at: Date;
  };
  payment_attempts: {
    id: string;
    order_id: string;
    outcome: 'success' | 'failure';
    created_at: Date;
  };
  refunds: {
    id: string;
    order_id: string;
    amount_minor: number;
    status: 'completed';
    created_at: Date;
  };
  jobs: {
    id: string;
    type: JobType;
    payload: unknown;
    run_at: Date;
    attempts: number;
    max_attempts: number;
    status: JobStatus;
    last_error: string | null;
    dedupe_key: string | null;
    created_at: Date;
    updated_at: Date;
  };
  email_logs: {
    id: string;
    order_id: string;
    to_email: string;
    subject: string;
    body: string;
    status: string;
    attempt: number;
    error: string | null;
    created_at: Date;
  };
}
