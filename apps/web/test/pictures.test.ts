// Where a component test's `page.screenshot({ path })` may write (vitest.config.ts). The tests' browser servers serve
// what is in the same folders, so the temp folder itself stays out.
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { isFileLoadingAllowed, resolveConfig } from "vitest/node";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));

test("a picture goes to its folder in the temp folder or the worktree, and nowhere else", async () => {
  const config = await resolveConfig({ root: ROOT });
  const allowed = (folder: string) => isFileLoadingAllowed(config, join(folder, "picture.png"));
  expect(allowed(join(tmpdir(), "caretook-pictures"))).toBe(true);
  expect(allowed(ROOT)).toBe(true);
  expect(allowed(tmpdir())).toBe(false);
  expect(allowed(homedir())).toBe(false);
});
