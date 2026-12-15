// Row types the tests import, as a `*.sync.ts` exports them.
import type { Filled, Loose } from "./sync/deviceRow";
import type { DeviceRow, members, providers } from "./sync/schema";

export type MemberRow = DeviceRow<typeof members, "id" | "display_name">;
export type ProviderRow = DeviceRow<typeof providers>;
export type FilledRow = Filled<DeviceRow<typeof members, "id" | "display_name">, "display_name">;
export type LooseRow = Loose<MemberRow, "display_name"> & { place_name: string };
export type HandRow = { id: string; display_name: string | null };
export interface HandInterface {
  id: string;
}
