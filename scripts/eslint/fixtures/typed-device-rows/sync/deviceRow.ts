// Stubs of apps/web/app/lib/sync/deviceRow.ts for typedDeviceRows.test.mjs.

export type Filled<Row, K extends keyof Row> = {
  [P in keyof Row]: P extends K ? NonNullable<Row[P]> : Row[P];
};
export type Loose<Row, K extends keyof Row> = Omit<Row, K> & Partial<Pick<Row, K>>;
export type Computed<T> = T;
