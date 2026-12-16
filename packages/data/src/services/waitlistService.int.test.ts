import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ok, system } from "../../test/fixtures";
import { MIN_FORM_MS } from "../domain/marketing/publicFormRules";
import { isError } from "../errors";
import { waitlistService } from ".";

// The trusted join from the demo site, against the real upsert.

const address = () => `wl${randomUUID().slice(0, 8)}@example.com`;
const entriesFor = async (email: string) =>
  ok(await waitlistService.list(system, { filter: { email: { type: "eq", value: email } } })).data;

describe("waitlistService.joinFromDemo", () => {
  it("stores a new address lowercased with the source page demo, and one row on a repeat in another case", async () => {
    const email = address();
    const first = ok(await waitlistService.joinFromDemo(` ${email.toUpperCase()} `));
    expect(first).toMatchObject({ stored: true, entry: { email } });

    const again = ok(await waitlistService.joinFromDemo(email.replace(/^w/, "W")));
    expect(again).toMatchObject({ stored: true, entry: { id: first.entry.id } });

    const rows = await entriesFor(email);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ email, firstName: null, caringFor: null, heardFrom: null });
    expect(rows[0]?.source).toEqual({ page: "demo" });
  });

  it("keeps a public-form entry's details and makes its source demo", async () => {
    const email = address();
    ok(
      await waitlistService.join({
        email,
        firstName: "Robin",
        caringFor: "parent",
        heardFrom: "A friend",
        source: { page: "/", utmSource: "newsletter" },
        elapsedMs: MIN_FORM_MS + 1000,
      }),
    );
    ok(await waitlistService.joinFromDemo(email));

    const rows = await entriesFor(email);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ firstName: "Robin", caringFor: "parent", heardFrom: "A friend" });
    expect(rows[0]?.source).toEqual({ page: "demo" });
  });

  it("refuses a bad address and stores nothing", async () => {
    const bad = `not-an-address-${randomUUID().slice(0, 8)}`;
    const res = await waitlistService.joinFromDemo(bad);
    expect(isError(res) && res.code).toBe("publicForms:invalid");
    expect(await entriesFor(bad)).toHaveLength(0);
  });
});
