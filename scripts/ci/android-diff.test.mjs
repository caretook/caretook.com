// Which CI runs build the Android app (android-diff.mjs).
import { describe, expect, it, vi } from "vitest";

import { planAndroid } from "./android-diff.mjs";

const REF = "ci/components/prd-android";
const APP = "apps/web/app/routes/app/groups/today.tsx";
const answer = async (/** @type {string[] | null} */ files, ref = REF) =>
  (await planAndroid(ref, async () => files)).android;

describe("the Android build in CI", () => {
  it.each([
    "apps/web/android/app/src/main/java/com/caretook/app/TextCapturePlugin.kt",
    "apps/web/android/variables.gradle",
    "apps/web/capacitor.config.ts",
    "apps/web/package.json",
    "pnpm-lock.yaml",
    ".github/workflows/ci.yml",
  ])("runs for %s, beside app code too", async (file) => {
    expect(await answer([APP, file])).toBe(true);
  });

  it("is left out for a diff that can't change it", async () => {
    expect(await answer([APP, "apps/web/ios/App/App/AppDelegate.swift", "docs/domain/native.md"])).toBe(
      false,
    );
  });

  it("runs when the diff is unknown or empty", async () => {
    expect(await answer(null)).toBe(true);
    expect(await answer([])).toBe(true);
  });

  it.each(["ci/candidate/x", "ci/release/x"])("always runs on %s, asking for no diff", async (ref) => {
    const changed = vi.fn(async () => [APP]);
    expect((await planAndroid(ref, changed)).android).toBe(true);
    expect(changed).not.toHaveBeenCalled();
  });
});
