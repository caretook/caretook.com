// What an account's password does at sign-in. Pure and client-safe: the
// sign-in refusal, the passkey email and the settings cards ask it, so the
// words always say what the server does.

/**
 * What the rule reads: whether the account has any passkey, and whether
 * two-factor is on (confirmed, never a setup left halfway). Absent facts read
 * as off, as in `twoFactorRequirement`.
 */
export type PasswordFacts = { hasPasskey?: boolean | null; twoFactorEnabled?: boolean | null };

/**
 * What the account's password does: signs in `alone`, signs in `withCode`
 * (the two-factor code after it), or is `refused`, even when it's right.
 */
export type PasswordUse = "alone" | "withCode" | "refused";

/**
 * Which ways in an account may use: the one place that decides it. With a
 * passkey and no two-factor the password is refused. A passkey, and an
 * emailed link or code, always sign in.
 */
export const waysIn = ({ hasPasskey, twoFactorEnabled }: PasswordFacts): { password: PasswordUse } => ({
  password: twoFactorEnabled ? "withCode" : hasPasskey ? "refused" : "alone",
});

/** Whether the password signs in with nothing else asked: no passkey, and no two-factor. */
export const passwordAloneSignsIn = (facts: PasswordFacts) => waysIn(facts).password === "alone";

/** Whether even the right password is refused: a passkey, and no two-factor. */
export const passwordRefused = (facts: PasswordFacts) => waysIn(facts).password === "refused";
