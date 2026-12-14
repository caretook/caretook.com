import { ORPCError } from "@orpc/client";
import { afterEach, expect, it, vi } from "vitest";
import { saveSettings } from "./me";
import { retireNudge } from "./retireNudge";

vi.mock("./me", () => ({ saveSettings: vi.fn() }));
afterEach(() => vi.restoreAllMocks());

it("logs a refused save by its code and the group, never the error itself", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(saveSettings).mockRejectedValue(new ORPCError("FORBIDDEN", { message: "for Avery" }));
  retireNudge("u-1", "g-1", "invite");
  await vi.waitFor(() => expect(logged).toHaveBeenCalledOnce());
  const line = logged.mock.calls[0]?.map(String).join(" ");
  expect(line).toContain("FORBIDDEN");
  expect(line).toContain("g-1");
  expect(line).not.toContain("Avery");
});
