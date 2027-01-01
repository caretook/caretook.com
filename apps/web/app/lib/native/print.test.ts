import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { printPage } from "./print";

const dialog = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock("@capacitor/core", () => ({ registerPlugin: () => ({ print: dialog }) }));

const FOOT = { start: "Pat Example", end: "Printed Jun 9, 2027" };
const print = vi.fn();

const on = (platform: "ios" | "web") => {
  vi.stubEnv("BUILD_TARGET", platform === "web" ? "web" : "native");
  vi.stubGlobal("Capacitor", { isNativePlatform: () => platform !== "web", getPlatform: () => platform });
};

beforeEach(() => {
  vi.stubGlobal("window", { print });
  vi.stubGlobal("document", {
    title: "Care booklet",
    getElementById: () => null,
    createElement: () => ({}),
    head: { append: () => undefined },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("printPage", () => {
  it("asks the iPhone for landscape paper only when told to", async () => {
    on("ios");
    await printPage({ foot: FOOT, landscape: true });
    await printPage({ landscape: false });
    await printPage();
    expect(dialog.mock.calls).toEqual([
      [{ title: "Care booklet", foot: FOOT, landscape: true }],
      [{ title: "Care booklet" }],
      [{ title: "Care booklet" }],
    ]);
  });

  it("prints by the browser on the web, landscape or not", async () => {
    on("web");
    await printPage({ landscape: true });
    await printPage();
    expect(print).toHaveBeenCalledTimes(2);
    expect(dialog).not.toHaveBeenCalled();
  });
});
