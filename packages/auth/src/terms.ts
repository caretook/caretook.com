import type { AppError } from "@caretook/data";

import { isError, legalAcceptanceService } from "@caretook/data";

/**
 * Whether this account owes Caretook's terms (`legalAcceptanceService.owesTerms`).
 * A failed read throws, as `asThrown` makes it (the AppError itself by
 * default), so it ends as a server error: never a token minted, never a pass.
 * Each caller raises its own refusal when the answer is yes.
 */
export const owesCaretookTerms = async (
  userId: string,
  asThrown: (error: AppError) => unknown = (error) => error,
) => {
  const owes = await legalAcceptanceService.owesTerms(userId);
  if (isError(owes)) throw asThrown(owes);
  return owes;
};
