import type { HomePlace } from "../providers/providerDirectory";
import type { HomeAddressRow } from "./homeAddress.sync";

import { providerParts } from "@caretook/data/i18n";
import { useMemo } from "react";
import { useGroup } from "../app-shell/group";
import { useText } from "../i18n/useText";
import { useHomeAddress } from "./homeAddress.sync";

/**
 * The care recipient's home as a place, live, for every member: "Edie's
 * home" with its address. Null without a street, since a city alone is no
 * place to drive to.
 */
export function useHomePlace(groupId: string, initialRows: HomeAddressRow[]): HomePlace | null {
  const t = useText(providerParts);
  const owner = useGroup().recipient?.displayName;
  const { street, text } = useHomeAddress(groupId, initialRows);
  const name = owner ? t("home.name", { name: owner }) : null;
  return useMemo(
    () => (street && text && owner && name ? { name, owner, address: text } : null),
    [street, text, owner, name],
  );
}
