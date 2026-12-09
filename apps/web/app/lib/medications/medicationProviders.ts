import type { PickableProvider } from "../providers/providerPicker";

import { isPharmacyType, isPrescriberType } from "@caretook/data/schema";
import { canAddPicked } from "../providers/providerPicker";

// The medication form's prescriber and pharmacy pickers, their pure parts:
// which of the group's providers each offers for the typed text, and when to
// offer adding the typed name as a new one. No React or database; web:unit
// tests it (so imports stay relative). The shared picker rules are
// lib/providers/providerPicker.ts.

export type ProviderRole = "prescriber" | "pharmacy";
export type { PickableProvider } from "../providers/providerPicker";
export { chosenLabel, PICKER_LIMIT } from "../providers/providerPicker";

/** Whether a provider can fill the role: a clinician or practice prescribes, a pharmacy fills. */
export const fitsRole = (role: ProviderRole, type: string) =>
  role === "prescriber" ? isPrescriberType(type) : isPharmacyType(type);

/**
 * Whether to offer adding the typed name as a new prescriber or pharmacy:
 * there's text, and no live provider that fits the role has that name
 * already (case and accents ignored).
 */
export const canAddProvider = (providers: readonly PickableProvider[], role: ProviderRole, text: string) =>
  canAddPicked(providers, (type) => fitsRole(role, type), text);
