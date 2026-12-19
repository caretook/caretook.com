import { afterEach, describe, expect, it, vi } from "vitest";

import { loader } from "./openai-apps-challenge";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("OpenAI's domain check", () => {
  it("answers with exactly the code as plain text, without surrounding spaces", async () => {
    vi.stubEnv("OPENAI_APPS_CHALLENGE", "  fictional-code-123\n");
    const response = loader();
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.text()).toBe("fictional-code-123");
  });

  it.each([undefined, "", "   "])("is not found when the code is %j", async (value) => {
    vi.stubEnv("OPENAI_APPS_CHALLENGE", value);
    const response = loader();
    expect(response.status).toBe(404);
    expect(await response.text()).toBe("");
  });
});
