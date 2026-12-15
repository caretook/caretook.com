import { defineNamespace } from "../namespace";

// The shared sentences the /app layout loads. Keep it small: it is in the app budget group.
export const shellText = defineNamespace("shellText", {
  writing_one: "{{names}} is writing",
  writing_other: "{{names}} are writing",
  writingIn_one: "{{names}} is writing: {{title}}",
  writingIn_other: "{{names}} are writing: {{title}}",
  liveDot_one: "Being written now by {{names}}",
  liveDot_other: "Being written now by {{names}}",
  editing_one: "{{names}} is editing",
  editing_other: "{{names}} are editing",
  someone: "Someone",
  removedProvider: "Removed provider",
  with: "with {{names}}",
  withMore_one: "with {{names}} and {{count}} more",
  withMore_other: "with {{names}} and {{count}} more",
});
