import type { Computed, Filled, Loose } from "./deviceRow";
import type { DeviceRow, noteDocuments } from "./schema";

import { describe, expectTypeOf, it } from "vitest";

type Row = DeviceRow<typeof noteDocuments, "id" | "snapshot" | "care_period_id">;

describe("Filled", () => {
  it("drops null from the named columns and keeps the rest", () => {
    expectTypeOf<Filled<Row, "snapshot">>().toEqualTypeOf<{
      id: string;
      snapshot: string;
      care_period_id: string | null;
    }>();
  });

  it("keeps an optional column optional", () => {
    expectTypeOf<Filled<{ a: string | null; b?: number | null }, "a">>().toEqualTypeOf<{
      a: string;
      b?: number | null;
    }>();
  });

  it("refuses a column the row doesn't have", () => {
    // @ts-expect-error -- not a column of the row
    expectTypeOf<Filled<Row, "missing">>().toBeObject();
  });
});

describe("Loose", () => {
  it("makes the named columns optional and keeps the rest", () => {
    expectTypeOf<Loose<Row, "snapshot">>().toEqualTypeOf<{
      id: string;
      snapshot?: string | null;
      care_period_id: string | null;
    }>();
  });

  it("refuses a column the row doesn't have", () => {
    // @ts-expect-error -- not a column of the row
    expectTypeOf<Loose<Row, "missing">>().toBeObject();
  });
});

describe("Computed", () => {
  it("is the type it is given", () => {
    expectTypeOf<Computed<{ n: number; last: string | null }>>().toEqualTypeOf<{
      n: number;
      last: string | null;
    }>();
  });
});
