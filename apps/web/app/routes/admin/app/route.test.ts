import { describe, expect, it, vi } from "vitest";

import { action } from "./route";

// The app page's rotate action: the service is faked (its rules are
// packages/api/src/admin/appsAdmin.int.test.ts's). The page shows the new
// secret beside the loaded app's client id, so the action must take nothing
// about the app from the posted form.

const rotateSecret = vi.hoisted(() => vi.fn());
vi.mock("~/.server/admin", () => ({
  requireStaff: () => Promise.resolve({ api: { admin: { app: { rotateSecret } } } }),
}));

const APP_ID = "5a7d0c00-0000-4000-8000-0000000a0001";

describe("/admin/apps/:appId rotate", () => {
  it("rotates the routed app and answers with no posted client id", async () => {
    rotateSecret.mockResolvedValue({ clientSecret: "rotated-secret-value" });
    const body = new FormData();
    body.set("intent", "rotate");
    body.set("reason", "Leaked in a log");
    body.set("clientId", "client-from-a-posted-field");
    body.set("appId", "5a7d0c00-0000-4000-8000-0000000a0999");
    const request = new Request(`https://caretook.test/admin/apps/${APP_ID}`, { method: "POST", body });

    const result = await action({ request, params: { appId: APP_ID } } as never);

    expect(rotateSecret).toHaveBeenCalledWith({ appId: APP_ID, reason: "Leaked in a log" });
    expect(result).toMatchObject({ ok: true, intent: "rotate", clientSecret: "rotated-secret-value" });
    expect(JSON.stringify(result)).not.toContain("client-from-a-posted-field");
  });
});
