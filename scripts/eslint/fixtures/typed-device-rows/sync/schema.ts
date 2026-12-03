// Stubs of the device schema (apps/web/app/lib/sync/schema.ts) for typedDeviceRows.test.mjs.

export type Table = { columns: Record<string, unknown> };

export type DeviceRow<T extends Table, C extends keyof T["columns"] = keyof T["columns"]> = {
  [K in C]: T["columns"][K];
};

export declare const members: { columns: { id: string; display_name: string | null; role: string } };
export declare const providers: { columns: { id: string; name: string } };
