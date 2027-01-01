import type { Answer, Job } from "./modelTry";

import { isNativeApp } from "~/lib/native/platform";

// The label check's own plugin (ios/App/App/ModelPicker.swift), compiled into that build alone: the phone's own
// model, asked to pick. Nothing here logs: what is asked can be a label's text.

type ModelPickerPlugin = {
  available(): Promise<{ model: boolean; system: string }>;
  ask(options: { job: Job; instruction: string; request: string }): Promise<Answer>;
};

/** Once, and in an object, never bare: the plugin is a proxy whose `then` never answers. */
let plugin: Promise<{ ModelPicker: ModelPickerPlugin }> | undefined;
const load = () =>
  (plugin ??= import("@capacitor/core").then(({ registerPlugin }) => ({
    ModelPicker: registerPlugin<ModelPickerPlugin>("ModelPicker"),
  })));

/** Whether this phone has a model to ask, and its system's version. */
export async function pickerAbility(): Promise<{ model: boolean; system: string }> {
  if (!isNativeApp()) return { model: false, system: "" };
  try {
    return await (await load()).ModelPicker.available();
  } catch {
    // Another build than the label check's, or Android: no plugin.
    return { model: false, system: "" };
  }
}

/** A little past the phone's own limit, which stops the model's work too. */
const LIMIT_MS = 6000;

/** One question, and how long the answer took. */
export async function askModel(
  job: Job,
  instruction: string,
  request: string,
): Promise<{ answer: Answer; ms: number }> {
  const from = performance.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Answer>((resolve) => {
    timer = setTimeout(() => resolve({ failed: "timeout" }), LIMIT_MS);
  });
  let answer: Answer;
  try {
    const { ModelPicker } = await load();
    answer = await Promise.race([ModelPicker.ask({ job, instruction, request }), late]);
  } catch {
    answer = { failed: "failed" };
  } finally {
    clearTimeout(timer);
  }
  return { answer, ms: performance.now() - from };
}
