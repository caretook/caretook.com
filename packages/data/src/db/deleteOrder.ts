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
