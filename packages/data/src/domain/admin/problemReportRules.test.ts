import { describe, expect, it } from "vitest";
import { maskEmail, maskName } from "./problemReportRules";

// How staff see a sender who didn't say they may be emailed. Made-up addresses.

describe("maskEmail", () => {
  it("leaves the first letters and the top-level domain, never more", () => {
    expect(maskEmail("maria@gmail.com")).toBe("m•••@g•••.com");
    expect(maskEmail("a.b@mail.example.co.uk")).toBe("a•••@m•••.uk");
    expect(maskEmail("x@localhost")).toBe("x•••@l•••");
    expect(maskEmail("not-an-address")).toBe("n•••");
  });
});

describe("maskName", () => {
  it("masks a name that gives the address away, and leaves any other", () => {
    expect(maskName("maria.lopez", "maria.lopez@example.com")).toBe("m•••");
    expect(maskName("Maria Lopez", "maria.lopez@example.com")).toBe("M•••");
    expect(maskName("maria.lopez@example.com", "other@example.com")).toBe("m•••");
    expect(maskName("Robin Lindqvist", "maria.lopez@example.com")).toBe("Robin Lindqvist");
  });
});
