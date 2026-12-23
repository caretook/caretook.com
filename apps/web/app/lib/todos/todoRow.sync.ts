import { contactSql } from "../providers/heldContact.sync";

/**
 * What a query of todo rows (`TodoRow`) selects: the row, and `contact`, the
 * saved person it's assigned to (`contactSql`). `alias` is what the query calls `todo`.
 */
export const todoRowSql = (alias = "todo") => `${alias}.*, ${contactSql(alias)}`;
