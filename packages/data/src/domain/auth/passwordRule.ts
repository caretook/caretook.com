// How an account may sign in. Pure and client-safe: the sign-in refusals, the
// emails and the settings cards ask it, so the words always say what the
// server does.

/**
 * What the rule reads: whether the account has any passkey, whether two-factor
 * is on (confirmed, never a setup left halfway), and whether the account is one
 * that signs in with its passkey alone once it has one (Caretook staff, while
 * the server's switch is on). Absent facts read as off, as in `twoFactorRequirement`.
 */
export type PasswordFacts = {
  hasPasskey?: boolean | null;
  twoFactorEnabled?: boolean | null;
  passkeyOnly?: boolean | null;
};

/**
 * What the account's password does: signs in `alone`, signs in `withCode`
 * (the two-factor code after it), or is `refused`, even when it's right.
 */
export type PasswordUse = "alone" | "withCode" | "refused";

/** Whether nothing but a passkey signs in: it has one, and it's an account the switch covers. */
export const onlyPasskeySignsIn = ({ hasPasskey, passkeyOnly }: PasswordFacts) =>
  Boolean(hasPasskey && passkeyOnly);

/**
 * Which ways in an account may use besides a passkey, which always signs in:
 * the one place that decides it. With a passkey and no two-factor the password
 * is refused; an emailed link or code signs in (`emailed`). Where only a
 * passkey does, neither.
 */
export const waysIn = (facts: PasswordFacts): { password: PasswordUse; emailed: boolean } => {
  if (onlyPasskeySignsIn(facts)) return { password: "refused", emailed: false };
  const { hasPasskey, twoFactorEnabled } = facts;
  return { password: twoFactorEnabled ? "withCode" : hasPasskey ? "refused" : "alone", emailed: true };
};

/** Whether the password signs in with nothing else asked: no passkey, and no two-factor. */
export const passwordAloneSignsIn = (facts: PasswordFacts) => waysIn(facts).password === "alone";

/** Whether even the right password is refused: a passkey and no two-factor, or a passkey alone signs in. */
export const passwordRefused = (facts: PasswordFacts) => waysIn(facts).password === "refused";
