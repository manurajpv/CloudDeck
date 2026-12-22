import 'server-only';

import { env } from '@/libs/env';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema';

type Database = ReturnType<typeof drizzle<typeof schema>>;

let database: Database | undefined;
let pool: pg.Pool | undefined;

export function getDb(): Database {
  if (!env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required to store environments.');
  }
  if (!database || !pool) {
    pool = new pg.Pool({ connectionString: env.DATABASE_URL });
    database = drizzle(pool, { schema });
  }
  return database;
}
