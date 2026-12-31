// Where a component test's `page.screenshot({ path })` may write (vitest.config.ts). The tests' browser servers serve
// what is in the same folders, so the temp folder itself stays out.
import type {} from "vitest/config"; // a resolved config's `test`

import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { isFileLoadingAllowed, resolveConfig } from "vitest/node";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));

test("a picture goes to its folder in the temp folder or the worktree, and nowhere else", async () => {
  const { test: tests } = await resolveConfig({ root: ROOT });
  // Each browser project's own server, as its config came out: one could allow more than the root config does.
  const browsers = (tests?.resolvedProjects ?? []).filter((one) => one.projectConfig.browser.enabled);
  expect(browsers.map((one) => one.projectConfig.name)).toEqual(
    expect.arrayContaining(["web:components", "web:components:ny", "ui:components"]),
  );
  for (const { projectConfig, viteConfig } of browsers) {
    const allowed = (folder: string) => isFileLoadingAllowed(viteConfig, join(folder, "picture.png"));
    expect(allowed(join(tmpdir(), "caretook-pictures")), projectConfig.name).toBe(true);
    expect(allowed(ROOT), projectConfig.name).toBe(true);
    expect(allowed(tmpdir()), projectConfig.name).toBe(false);
    expect(allowed(homedir()), projectConfig.name).toBe(false);
  }
});
