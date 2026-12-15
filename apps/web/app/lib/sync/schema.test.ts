import type { DeviceColumn, DeviceRow, carePeriods, noteDocuments } from "./schema";

import { describe, expectTypeOf, it } from "vitest";

describe("DeviceRow", () => {
  it("types every column snake_case, nullable as the table declares it", () => {
    expectTypeOf<DeviceRow<typeof carePeriods>>().toEqualTypeOf<{
      id: string;
      group_id: string | null;
      recipient_id: string | null;
      type: string | null;
      label: string | null;
      place_provider_id: string | null;
      place_detail: string | null;
      started_at: string | null;
      date_only: number | null;
      deleted_at: string | null;
      created_at: string | null;
      updated_at: string | null;
      created_by: string | null;
      updated_by: string | null;
    }>();
  });

  it("keeps only the columns named", () => {
    expectTypeOf<DeviceRow<typeof noteDocuments, "id" | "snapshot">>().toEqualTypeOf<{
      id: string;
      snapshot: string | null;
    }>();
  });

  it("names the columns by their SQLite names", () => {
    expectTypeOf<"care_period_id">().toExtend<DeviceColumn<typeof noteDocuments>>();
    expectTypeOf<"carePeriodId">().not.toExtend<DeviceColumn<typeof noteDocuments>>();
  });
});
