import { Pool } from 'pg';

const globalPool = globalThis as typeof globalThis & { invoiceFlowPool?: Pool };
const pool = globalPool.invoiceFlowPool ?? new Pool({ connectionString: process.env.DATABASE_URL });
if (process.env.NODE_ENV !== 'production') globalPool.invoiceFlowPool = pool;

export async function ensureSchema(): Promise<void> {
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    id text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`);
}

export { pool };
