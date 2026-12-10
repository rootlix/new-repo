import { config } from 'dotenv';
import { z } from 'zod';

config();

export const env = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().default(3000),
    DATABASE_URL: z.string().min(1),
    PAYMENT_EXPIRY_MINUTES: z.coerce.number().default(10),
    JOB_POLL_INTERVAL_MS: z.coerce.number().default(2000),
    EMAIL_SIMULATE_FAILURE_RATE: z.coerce.number().min(0).max(1).default(0),
    CORS_ORIGIN: z.string().default('http://localhost:5173'),
  })
  .parse(process.env);
