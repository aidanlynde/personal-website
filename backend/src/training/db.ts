// Training's own pool on the same DATABASE_URL as the CRM. It has private type parsers
// (DATE → 'YYYY-MM-DD' string, NUMERIC → number) so CRM query results are unaffected.
import { Pool, types, type PoolClient } from 'pg'

const parsers: Record<number, (v: string) => unknown> = {
  1082: (v: string) => v, // date
  1700: (v: string) => parseFloat(v), // numeric (weights, NUMERIC(7,2))
}

let pool: Pool | null = null

export function getPool(): Pool {
  if (pool) return pool
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set')
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
    types: {
      getTypeParser: ((oid: number, format?: 'text' | 'binary') =>
        parsers[oid] ?? types.getTypeParser(oid, format as 'text')) as typeof types.getTypeParser,
    },
  })
  pool.on('error', err => console.error('[training] pool error', err))
  return pool
}

export type Queryable = Pick<PoolClient, 'query'>

export async function query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]> {
  const result = await getPool().query(text, params)
  return result.rows as T[]
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect()
  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}
