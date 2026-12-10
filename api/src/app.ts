import cors from '@fastify/cors';
import Fastify from 'fastify';
import { ZodError, z } from 'zod';
import { env } from './config/env.js';
import { AppError } from './shared/errors.js';
import {
  createOrder,
  findCustomerByEmail,
  getOrder,
  listOrders,
  listProducts,
  requestRefund,
  simulatePayment,
} from './modules/orders/orders.service.js';
import { ensureSweepJob, startPoller } from './workers/poller.js';

const openRunSchema = z.object({
  buyerEmail: z.email(),
  picks: z
    .array(
      z.object({
        sku: z.string().min(1),
        qty: z.number().int().positive(),
      }),
    )
    .min(1),
  code: z.string().min(1).optional(),
});

const cardSchema = z.object({
  result: z.enum(['pass', 'fail']),
});

export async function buildApp(options?: { startPoller?: boolean }) {
  const app = Fastify({ logger: true });
  await app.register(cors, { origin: env.CORS_ORIGIN });

  // Allow POST with Content-Type JSON and empty body (e.g. undo-payment)
  app.addContentTypeParser(
    'application/json',
    { parseAs: 'string' },
    (req, body, done) => {
      if (!body || body.length === 0) {
        done(null, {});
        return;
      }
      try {
        done(null, JSON.parse(String(body)));
      } catch (error) {
        done(error as Error, undefined);
      }
    },
  );

  app.setErrorHandler((error, _req, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        error: error.code,
        detail: error.message,
      });
    }
    if (error instanceof ZodError) {
      return reply.status(400).send({
        error: 'VALIDATION_ERROR',
        detail: 'Request validation failed',
        issues: error.issues,
      });
    }
    app.log.error(error);
    return reply.status(500).send({
      error: 'INTERNAL_ERROR',
      detail: 'Internal server error',
    });
  });

  app.get('/api/health', async () => ({ alive: true }));

  app.get('/api/stock', async () => ({ stock: await listProducts() }));

  app.get('/api/buyers/lookup', async (req) => {
    const query = z.object({ email: z.email() }).parse(req.query);
    return findCustomerByEmail(query.email);
  });

  app.post('/api/runs', async (req, reply) => {
    const body = openRunSchema.parse(req.body);
    const order = await createOrder({
      email: body.buyerEmail,
      items: body.picks.map((p) => ({ productId: p.sku, quantity: p.qty })),
      couponCode: body.code,
    });
    return reply.code(201).send(order);
  });

  app.get('/api/runs', async () => ({ runs: await listOrders() }));

  app.get<{ Params: { id: string } }>('/api/runs/:id', async (req) =>
    getOrder(req.params.id),
  );

  app.post<{ Params: { id: string } }>(
    '/api/runs/:id/card',
    async (req, reply) => {
      const body = cardSchema.parse(req.body);
      const outcome = body.result === 'pass' ? 'success' : 'failure';
      const order = await simulatePayment(req.params.id, outcome);
      return reply.code(201).send(order);
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/runs/:id/undo-payment',
    async (req, reply) => {
      const order = await requestRefund(req.params.id);
      return reply.code(201).send(order);
    },
  );

  let timer: NodeJS.Timeout | undefined;
  app.addHook('onReady', async () => {
    if (options?.startPoller === false) return;
    await ensureSweepJob();
    timer = startPoller();
  });
  app.addHook('onClose', async () => {
    if (timer) clearInterval(timer);
  });

  return app;
}
