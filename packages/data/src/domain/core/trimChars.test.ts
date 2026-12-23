import { describe, expect, it } from "vitest";

import { emailKey } from "../../db/schema/auth/emailKey";
import { trimEndChars, trimStartChars } from "./trimChars";

describe("trimStartChars and trimEndChars", () => {
  it("trim the whole run at their own end, and only there", () => {
    expect(trimStartChars("..a..b..", ".")).toBe("a..b..");
    expect(trimEndChars("..a..b..", ".")).toBe("..a..b");
    expect(trimEndChars("done?!.", ".!?")).toBe("done");
  });

  it("leave nothing of a text that is all trimmed", () => {
    expect(trimStartChars("?!.", ".!?")).toBe("");
    expect(trimEndChars("?!.", ".!?")).toBe("");
  });

  it("key an inbox by the trimmed address, other whitespace left in", () => {
    expect(emailKey(" \t\r\n Rosa.Lind+care@Gmail.com \n\t")).toBe("rosalind@gmail.com");
    expect(emailKey(" \n\r\t ")).toBe("");
    for (const ch of ["\u00a0", "\v", "\ufeff"])
      expect(emailKey(` rosa@example.com${ch} `)).toBe(`rosa@example.com${ch}`);
  });
});
