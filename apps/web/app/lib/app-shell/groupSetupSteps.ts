/** The setup pages' steps, in flow order (`/app/groups/:groupId/setup/<step>`). */
export const GROUP_SETUP_STEPS = ["providers", "profile", "medications", "period"] as const;
export type GroupSetupStep = (typeof GROUP_SETUP_STEPS)[number];
export const isGroupSetupStep = (value: unknown): value is GroupSetupStep =>
  (GROUP_SETUP_STEPS as readonly unknown[]).includes(value);
