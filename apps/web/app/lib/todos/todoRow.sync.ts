/**
 * What a query of todo rows (`TodoRow`) selects: the row, and `contact`, the
 * saved person it's assigned to as `{ name, type }` JSON, null when there's
 * none or they were deleted. `alias` is what the query calls `todo`.
 */
export const todoRowSql = (alias = "todo") =>
  `${alias}.*, (SELECT json_object('name', person.name, 'type', person.type) FROM provider person
    WHERE person.id = ${alias}.contact_id AND person.deleted_at IS NULL) AS contact`;
