/** The setup pages' steps, in flow order: the one list every setup page, link and rule reads. */
export const GROUP_SETUP_STEPS = ["providers", "medications"] as const;
export type GroupSetupStep = (typeof GROUP_SETUP_STEPS)[number];
export const isGroupSetupStep = (value: unknown): value is GroupSetupStep =>
  (GROUP_SETUP_STEPS as readonly unknown[]).includes(value);

/** Each step's segment in its page's address (`/app/groups/:groupId/setup/<segment>`). */
export const SETUP_STEP_SEGMENTS: Record<GroupSetupStep, string> = {
  providers: "contacts",
  medications: "medications",
};

/** The step a setup path is on (its last segment), or null for anything else. */
export const setupStepAt = (pathname: string): GroupSetupStep | null => {
  const last = pathname.replace(/\/+$/, "").split("/").pop();
  return GROUP_SETUP_STEPS.find((step) => SETUP_STEP_SEGMENTS[step] === last) ?? null;
};

/** The step after this one, or null when it's the last. */
export const nextSetupStep = (step: GroupSetupStep): GroupSetupStep | null =>
  GROUP_SETUP_STEPS[GROUP_SETUP_STEPS.indexOf(step) + 1] ?? null;
