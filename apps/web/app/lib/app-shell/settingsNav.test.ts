import type { SettingsItem } from "./settingsNav";

import { Settings } from "lucide-react";
import { describe, expect, it } from "vitest";
import { appUrls } from "./appUrls";
import { isSettingsList, settingsCurrent } from "./settingsNav";

const row = (id: "account" | "display" | "devices", covers?: string[]): SettingsItem => ({
  id,
  label: id,
  description: "",
  icon: Settings,
  path: appUrls.settings(id),
  covers,
});
const display = row("display");
const account = row("account", [appUrls.settings("contact"), appUrls.settings("data")]);

describe("settingsCurrent", () => {
  it('is "page" on the subpage itself, with or without a trailing slash', () => {
    expect(settingsCurrent(display, "/app/settings/display")).toBe("page");
    expect(settingsCurrent(display, "/app/settings/display/")).toBe("page");
    expect(settingsCurrent(account, "/app/settings/account")).toBe("page");
  });
  it('is "true" on a path the row covers, and on a page inside either', () => {
    expect(settingsCurrent(display, "/app/settings/display/more")).toBe("true");
    expect(settingsCurrent(account, "/app/settings/contact")).toBe("true");
    expect(settingsCurrent(account, "/app/settings/data/")).toBe("true");
    expect(settingsCurrent(account, "/app/settings/data/more")).toBe("true");
  });
  it("is undefined on the list, another subpage, or a path that only starts the same", () => {
    expect(settingsCurrent(display, "/app/settings")).toBeUndefined();
    expect(settingsCurrent(display, "/app/settings/devices")).toBeUndefined();
    expect(settingsCurrent(row("devices"), "/app/settings/display")).toBeUndefined();
    expect(settingsCurrent(display, "/app/settings/displayx")).toBeUndefined();
    expect(settingsCurrent(account, "/app/settings/datax")).toBeUndefined();
  });
});

describe("isSettingsList", () => {
  it("is true only on the list itself", () => {
    expect(isSettingsList("/app/settings", appUrls.settings())).toBe(true);
    expect(isSettingsList("/app/settings/", appUrls.settings())).toBe(true);
    expect(isSettingsList("/app/settings/display", appUrls.settings())).toBe(false);
    expect(isSettingsList("/app", appUrls.settings())).toBe(false);
  });
});
