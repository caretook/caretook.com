/** The setup pages' steps, in flow order. */
export const GROUP_SETUP_STEPS = ["providers", "profile", "medications", "period"] as const;
export type GroupSetupStep = (typeof GROUP_SETUP_STEPS)[number];
export const isGroupSetupStep = (value: unknown): value is GroupSetupStep =>
  (GROUP_SETUP_STEPS as readonly unknown[]).includes(value);

/** Each step's segment in its page's address (`/app/groups/:groupId/setup/<segment>`). */
export const SETUP_STEP_SEGMENTS: Record<GroupSetupStep, string> = {
  providers: "contacts",
  profile: "profile",
  medications: "medications",
  period: "period",
};
