/** What a raw query's row is made of, beside `DeviceRow`: a table row narrowed or loosened by column. */

/** The row with the named columns never null, the rest unchanged. */
export type Filled<Row, K extends keyof Row> = {
  [P in keyof Row]: P extends K ? NonNullable<Row[P]> : Row[P];
};

/** The row with the named columns optional, the rest unchanged. */
export type Loose<Row, K extends keyof Row> = {
  [P in keyof (Omit<Row, K> & Partial<Pick<Row, K>>)]: (Omit<Row, K> & Partial<Pick<Row, K>>)[P];
};

/** A row of computed columns only, belonging to no one table. */
export type Computed<T> = T;
