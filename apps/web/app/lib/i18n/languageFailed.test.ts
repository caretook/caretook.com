import { describe, expect, it, vi } from "vitest";
import { chooseLanguage } from "./chooseLanguage";

vi.mock("@caretook/data/i18n", async (original) => ({
  ...(await original<object>()),
  loadTranslations: () => Promise.reject(new TypeError("offline")),
}));

describe("a choice whose text can't be fetched", () => {
  it("fails, and isn't kept on the device", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const setItem = vi.fn();
    vi.stubGlobal("localStorage", { setItem });
    expect(await chooseLanguage("es")).toBe("failed");
    expect(setItem).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
