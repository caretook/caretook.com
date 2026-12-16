import { describe, expect, it } from "vitest";
import { refusalWhileRetried } from "./refusalWhileRetried";

// The refusal a waiting file shows while it is tried again: the files' list
// and a symptom's row both read it here.

const CODE = "documentService:groupFull";

describe("refusalWhileRetried", () => {
  it("gives a refused file's code, not busy, when it isn't being tried", () => {
    expect(refusalWhileRetried({ refused: CODE, firstId: "a" }, new Map())).toEqual({
      code: CODE,
      busy: false,
    });
  });

  it("keeps the remembered code, busy, while a retry has cleared the refusal", () => {
    expect(refusalWhileRetried({ firstId: "a" }, new Map([["a", CODE]]))).toEqual({ code: CODE, busy: true });
  });

  it("gives no code for a file that only waits, nor one another file's retry remembers", () => {
    expect(refusalWhileRetried({ firstId: "a" }, new Map([["b", CODE]]))).toEqual({
      code: undefined,
      busy: false,
    });
  });
});
