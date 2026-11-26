export * as schema from './schema';
export * from './schema';
export * from './client';
export * from './context';
export { createPgliteDb, APP_ROLE } from './pglite';
export * from './types';
// Re-export query helpers so apps use the SAME drizzle-orm instance as the schema.
export {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  or,
  sql,
} from 'drizzle-orm';
export type { SQL } from 'drizzle-orm';
