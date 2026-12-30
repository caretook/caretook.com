// What an account's password does at sign-in. Pure and client-safe: the
// sign-in refusal, the passkey email and the settings cards ask it, so the
// words always say what the server does.

/**
 * What the rule reads: whether the account has any passkey, and whether
 * two-factor is on (confirmed, never a setup left halfway). Absent facts read
 * as off, as in `twoFactorRequirement`.
 */
export type PasswordFacts = { hasPasskey?: boolean | null; twoFactorEnabled?: boolean | null };

/** Whether the password signs in with nothing else asked: no passkey, and no two-factor. */
export const passwordAloneSignsIn = ({ hasPasskey, twoFactorEnabled }: PasswordFacts) =>
  !hasPasskey && !twoFactorEnabled;

/**
 * Whether even the right password is refused: the account has a passkey and
 * no two-factor. With two-factor on, the password signs in with its code.
 */
export const passwordRefused = ({ hasPasskey, twoFactorEnabled }: PasswordFacts) =>
  Boolean(hasPasskey) && !twoFactorEnabled;
