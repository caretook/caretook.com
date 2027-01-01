import { isStaff } from "@caretook/data";

/** Whether an account of this role signs in with a passkey alone once it has one. */
export const staffPasskeyOnly = (
  roleNames: readonly string[] | null | undefined,
  env: NodeJS.ProcessEnv = process.env,
) => env.ADMIN_PASSKEY_ONLY?.trim() === "1" && isStaff(roleNames);
