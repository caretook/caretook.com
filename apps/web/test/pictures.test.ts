// Where a component test's `page.screenshot({ path })` may write (vitest.config.ts): Vitest refuses a path that
// neither the project's Vite config nor the root one, asked here, may load.
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { isFileLoadingAllowed, resolveConfig } from "vitest/node";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));

test("a picture goes to the temp folder or the worktree, and nowhere else", async () => {
  const config = await resolveConfig({ root: ROOT });
  const allowed = (folder: string) => isFileLoadingAllowed(config, join(folder, "picture.png"));
  expect(allowed(tmpdir())).toBe(true);
  expect(allowed(ROOT)).toBe(true);
  expect(allowed(homedir())).toBe(false);
});
