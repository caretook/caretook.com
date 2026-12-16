import { describe, expect, it } from "vitest";
import { FILE_KEY_BYTES } from "./documentRules";
import { FILE_AAD, open, seal, sealedIdOf } from "./fileSeal";

const OWN = "00000000-0000-4000-8000-000000000001";
const TEMPLATE = "00000000-0000-4000-8000-000000000002";

describe("sealedIdOf", () => {
  it("names the id a shared file was sealed under, else the document's own", () => {
    expect(sealedIdOf({ id: OWN, sealedAs: TEMPLATE })).toBe(TEMPLATE);
    expect(sealedIdOf({ id: OWN, sealedAs: null })).toBe(OWN);
  });

  it("opens a copy's shared file, which the copy's own id can't", async () => {
    const key = crypto.getRandomValues(new Uint8Array(FILE_KEY_BYTES));
    const bytes = new TextEncoder().encode("A made-up insurance card");
    const sealed = await seal(key, bytes, FILE_AAD(TEMPLATE));
    const copy = { id: OWN, sealedAs: TEMPLATE };

    expect(await open(key, sealed, FILE_AAD(sealedIdOf(copy)))).toEqual(bytes);
    await expect(open(key, sealed, FILE_AAD(copy.id))).rejects.toThrow();
  });
});
