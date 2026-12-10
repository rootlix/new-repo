import { id } from '../shared/ids.js';
import { db, pool } from './client.js';

async function main() {
  await db.deleteFrom('email_logs').execute();
  await db.deleteFrom('jobs').execute();
  await db.deleteFrom('refunds').execute();
  await db.deleteFrom('payment_attempts').execute();
  await db.deleteFrom('order_items').execute();
  await db.deleteFrom('orders').execute();
  await db.deleteFrom('customer_coupons').execute();
  await db.deleteFrom('customers').execute();
  await db.deleteFrom('products').execute();

  const priya = id('cus');
  const cian = id('cus');
  const jordan = id('cus');

  // Three customers; IE shopper has zero coupons on purpose
  await db
    .insertInto('customers')
    .values([
      {
        id: priya,
        name: 'Priya Shah',
        email: 'priya.shah@example.com',
        delivery_country: 'GB',
        order_currency: 'GBP',
        completed_orders_count: 0,
        abandoned_orders_count: 2,
      },
      {
        id: cian,
        name: 'Cian Doyle',
        email: 'cian.doyle@example.ie',
        delivery_country: 'IE',
        order_currency: 'EUR',
        completed_orders_count: 6,
        abandoned_orders_count: 1,
      },
      {
        id: jordan,
        name: 'Jordan Blake',
        email: 'jblake+fieldkit@example.com',
        delivery_country: 'GB',
        order_currency: 'GBP',
        completed_orders_count: 1,
        abandoned_orders_count: 0,
      },
    ])
    .execute();

  // Only two live coupons + one dead — sparse vs other demos
  await db
    .insertInto('customer_coupons')
    .values([
      {
        id: id('cpn'),
        customer_id: priya,
        code: 'pk-15',
        expired: false,
        discount_percentage: 15,
        category: null,
      },
      {
        id: id('cpn'),
        customer_id: jordan,
        code: 'TIMBER18',
        expired: false,
        discount_percentage: 18,
        category: 'furniture',
      },
      {
        id: id('cpn'),
        customer_id: priya,
        code: 'old-summer',
        expired: true,
        discount_percentage: 9,
        category: null,
      },
    ])
    .execute();

  // Six products; portable monitor instead of "4K 27", workbench instead of dining table
  await db
    .insertInto('products')
    .values([
      {
        id: id('prd'),
        name: 'Pine Workbench',
        short_description: 'Solid top with lower shelf.',
        in_stock: 7,
        allow_selling_when_out_of_stock: false,
        category: 'furniture',
        gbp_minor: 21900,
        eur_minor: 24900,
      },
      {
        id: id('prd'),
        name: 'Drafting Stool',
        short_description: 'Height-adjustable workshop stool.',
        in_stock: 11,
        allow_selling_when_out_of_stock: false,
        category: 'furniture',
        gbp_minor: 8900,
        eur_minor: 9900,
      },
      {
        id: id('prd'),
        name: 'Sport Buds',
        short_description: 'Sweat-resistant true wireless.',
        in_stock: 22,
        allow_selling_when_out_of_stock: false,
        category: 'electronics',
        gbp_minor: 6900,
        eur_minor: 7900,
      },
      {
        id: id('prd'),
        name: 'Portable Monitor 15"',
        short_description: 'USB-C travel screen.',
        in_stock: 5,
        allow_selling_when_out_of_stock: false,
        category: 'electronics',
        gbp_minor: 19900,
        eur_minor: 22900,
      },
      {
        id: id('prd'),
        name: 'Spare Bulb Pack',
        short_description: 'Always purchasable accessory.',
        in_stock: 0,
        allow_selling_when_out_of_stock: true,
        category: null,
        gbp_minor: 900,
        eur_minor: 1000,
      },
      {
        id: id('prd'),
        name: 'Workshop Sticker Pack',
        short_description: 'GBP-only merch (no EUR).',
        in_stock: 200,
        allow_selling_when_out_of_stock: false,
        category: null,
        gbp_minor: 250,
        eur_minor: null,
      },
    ])
    .execute();

  await db
    .insertInto('jobs')
    .values({
      id: id('job'),
      type: 'expire_orders_sweep',
      payload: {},
      status: 'pending',
      run_at: new Date(),
      attempts: 0,
      max_attempts: 100000,
      dedupe_key: 'expire_orders_sweep',
    })
    .execute();

  console.log('Seeded: priya.shah@example.com, cian.doyle@example.ie, jblake+fieldkit@example.com');
  console.log('Seeded products: 6');
  await pool.end();
}

main().catch(async (error) => {
  console.error(error);
  await pool.end();
  process.exit(1);
});
