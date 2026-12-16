import type { Tx } from "./types";

import { sql } from "drizzle-orm";

/** A foreign key between two tables: `child` references `parent`. */
export type Reference = { child: string; parent: string };

/**
 * `tables` ordered so each comes before every table it references: deleting
 * in this order never breaks a foreign key. A table's reference to itself is
 * fine (one statement); null when tables reference each other in a cycle.
 */
export const deleteOrder = (tables: string[], references: Reference[]): string[] | null => {
  const left = new Set(tables);
  const order: string[] = [];
  while (left.size) {
    const free = [...left].filter(
      (table) => !references.some((r) => r.parent === table && r.child !== table && left.has(r.child)),
    );
    if (!free.length) return null;
    for (const table of free.sort()) {
      left.delete(table);
      order.push(table);
    }
  }
  return order;
};

/**
 * Every foreign key between the app's tables, for `deleteOrder`. The app's
 * tables are all in `public`: the migrations create them there (and `clear`
 * makes it again), and each integration worker has a database of its own,
 * not a schema, so `public` is right for staging and the tests alike.
 */
export const references = async (tx: Tx): Promise<Reference[]> => {
  const { rows } = await tx.execute<Reference>(sql`
    SELECT child.relname AS child, parent.relname AS parent
    FROM pg_constraint c
    JOIN pg_class child ON child.oid = c.conrelid
    JOIN pg_class parent ON parent.oid = c.confrelid
    JOIN pg_namespace n ON n.oid = child.relnamespace
    WHERE c.contype = 'f' AND n.nspname = 'public'`);
  return rows;
};
