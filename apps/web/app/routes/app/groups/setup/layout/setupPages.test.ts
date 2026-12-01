import { describe, expect, it } from "vitest";
import { GROUP_SETUP_STEPS } from "../../../../../lib/app-shell/groupSetup";
import { nextSetupPage, onInstall, onTryJot, SETUP_PAGES, setupPageAt } from "./setupPages";

const groupId = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b01";

describe("setupPageAt", () => {
  it("reads the step a setup path is on", () => {
    expect(setupPageAt(`/app/groups/${groupId}/setup/providers`)).toBe("providers");
    expect(setupPageAt(`/app/groups/${groupId}/setup/providers/`)).toBe("providers");
    expect(setupPageAt(`/app/groups/${groupId}/setup/period`)).toBe("period");
  });

  it("is null off a page", () => {
    expect(setupPageAt(`/app/groups/${groupId}/setup`)).toBeNull();
    expect(setupPageAt(`/app/groups/${groupId}/setup/bogus`)).toBeNull();
  });

  it("is null on Try Jot, which is no step", () => {
    expect(setupPageAt(`/app/groups/${groupId}/setup/jot`)).toBeNull();
  });
});

describe("onTryJot", () => {
  it("is the page after the steps, and no other", () => {
    expect(onTryJot(`/app/groups/${groupId}/setup/jot`, groupId)).toBe(true);
    expect(onTryJot(`/app/groups/${groupId}/setup/jot/`, groupId)).toBe(true);
    expect(onTryJot(`/app/groups/${groupId}/setup/period`, groupId)).toBe(false);
    expect(onTryJot(`/app/groups/${groupId}/jot`, groupId)).toBe(false);
  });
});

describe("onInstall", () => {
  it("is the page after Try Jot, and no other", () => {
    expect(onInstall(`/app/groups/${groupId}/setup/install`, groupId)).toBe(true);
    expect(onInstall(`/app/groups/${groupId}/setup/install/`, groupId)).toBe(true);
    expect(onInstall(`/app/groups/${groupId}/setup/jot`, groupId)).toBe(false);
    expect(setupPageAt(`/app/groups/${groupId}/setup/install`)).toBeNull();
  });
});

describe("nextSetupPage", () => {
  it("walks every step in flow order", () => {
    expect(SETUP_PAGES).toEqual(GROUP_SETUP_STEPS);
    expect(nextSetupPage("providers")).toBe("profile");
    expect(nextSetupPage("profile")).toBe("medications");
    expect(nextSetupPage("medications")).toBe("period");
  });

  it("is null on the last page, so Next goes to Try Jot", () => {
    expect(nextSetupPage(SETUP_PAGES[SETUP_PAGES.length - 1] ?? "providers")).toBeNull();
  });
});
