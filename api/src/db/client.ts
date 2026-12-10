import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import { env } from '../config/env.js';
import type { Database } from './types.js';

export const pool = new pg.Pool({ connectionString: env.DATABASE_URL });

export const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool }),
});

export type Db = typeof db;
export type Trx = Parameters<Parameters<Db['transaction']>[0]>[0];
