// Where a component test's `page.screenshot({ path })` may write (vitest.config.ts). The tests' browser servers serve
// what is in the same folders, so the temp folder itself stays out.
import type {} from "vitest/config"; // a resolved config's `test`

import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfigFromFile } from "vite";
import { expect, test } from "vitest";
import { isFileLoadingAllowed, resolveConfig } from "vitest/node";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));

/** The names of the projects vitest.config.ts defines with a browser. */
const browserProjects = async () => {
  const loaded = await loadConfigFromFile(
    { command: "serve", mode: "test" },
    join(ROOT, "vitest.config.ts"),
    ROOT,
  );
  return (loaded?.config.test?.projects ?? []).flatMap((one) =>
    typeof one === "object" && "test" in one && one.test?.browser?.enabled ? [one.test.name] : [],
  );
};

test("a picture goes to its folder in the temp folder or the worktree, and nowhere else", async () => {
  const root = await resolveConfig({ root: ROOT });
  // Each browser project's own server, as its config came out: one could allow more than the root config does.
  const browsers = (root.test?.resolvedProjects ?? []).filter((one) => one.projectConfig.browser.enabled);
  const defined = await browserProjects();
  expect(defined.length).toBeGreaterThan(0);
  expect(browsers.map((one) => one.projectConfig.name)).toEqual(expect.arrayContaining(defined));
  for (const { name, config } of [
    { name: "the root", config: root },
    ...browsers.map((one) => ({ name: one.projectConfig.name, config: one.viteConfig })),
  ]) {
    const allowed = (folder: string) => isFileLoadingAllowed(config, join(folder, "picture.png"));
    expect(allowed(join(tmpdir(), "caretook-pictures")), name).toBe(true);
    expect(allowed(ROOT), name).toBe(true);
    expect(allowed(tmpdir()), name).toBe(false);
    expect(allowed(homedir()), name).toBe(false);
  }
});
