import { describe, expect, it } from "vitest";
import { appUrls } from "../app-shell/appUrls";

const G = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0001";

describe("appUrls: profile", () => {
  it("drops an unknown sheet", () => {
    expect(appUrls.profile(G, "basics")).toBe(`/app/groups/${G}/profile/basics`);
    expect(appUrls.profile(G, "note")).toBe(`/app/groups/${G}/profile/note`);
    expect(appUrls.profile(G, "routine")).toBe(`/app/groups/${G}/profile/routine`);
    // @ts-expect-error: only the listed sheets exist.
    expect(appUrls.profile(G, "bogus")).toBe(`/app/groups/${G}/profile`);
  });

  it("has the profile's Allergies band, and an allergy's sheets over the profile", () => {
    expect(appUrls.profileAllergies(G)).toBe(`/app/groups/${G}/profile#allergies`);
    expect(appUrls.newAllergy(G)).toBe(`/app/groups/${G}/profile/allergies/new`);
    expect(appUrls.allergy(G, "a 1")).toBe(`/app/groups/${G}/profile/allergies/a%201`);
  });

  it("has an insurance plan's sheets over the profile", () => {
    expect(appUrls.newInsurancePlan(G)).toBe(`/app/groups/${G}/profile/insurance/new`);
    expect(appUrls.insurancePlan(G, "p 1")).toBe(`/app/groups/${G}/profile/insurance/p%201`);
  });

  it("encodes a condition's id", () => {
    expect(appUrls.condition(G, "c 1")).toBe(`/app/groups/${G}/profile/conditions/c%201`);
  });
});
