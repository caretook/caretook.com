import type { ReactNode } from "react";
import type { HomePlace } from "~/lib/providers/providerDirectory";

import { providerParts } from "@caretook/data/i18n";
import { House } from "lucide-react";
import { ContactActions } from "./ContactActions";
import { ContactName, ContactRow } from "./ContactRow";
import { ProviderRowContact } from "./ProviderRowContact";
import { PLAIN_FILL } from "./ProviderTypeIcon";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { listActions } from "~/lib/providers/contactActions";

/** The home's mark: a plain house, as no kind of provider has. */
export function HomeIcon({ className = "size-9" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-home-icon=""
      className={`grid shrink-0 place-items-center rounded-full ${PLAIN_FILL} ${className}`}
    >
      <House className="size-4" />
    </span>
  );
}

/** What a home's links reach, named for whose it is ("Open Edie's address in maps"). */
export const homeContact = ({ owner, address }: HomePlace) => ({
  name: owner,
  phones: [],
  email: null,
  address,
});

/**
 * The care recipient's home among the places, drawn as they are
 * (`ContactRow`): it opens the profile at its Location, where the address is
 * kept, or a read-only sheet (`open`, the easy roles). It isn't a saved
 * provider, so it has no kind, tags or page of its own.
 */
export function HomeRow({
  home,
  look,
  title,
  open,
}: {
  home: HomePlace;
  look: "full" | "condensed";
  /** The name as shown (search's, marked). */
  title?: ReactNode;
  open?: () => void;
}) {
  const t = useText(providerParts);
  const words = useWords();
  const { id: groupId } = useGroup();
  const contact = homeContact(home);
  const condensed = look === "condensed";
  return (
    <ContactRow
      look={look}
      mark={<HomeIcon className={condensed ? "size-8" : undefined} />}
      name={
        <ContactName to={open ? undefined : appUrls.profileLocation(groupId)} open={open}>
          {title ?? home.name}
        </ContactName>
      }
      quiet={t("home.kind")}
      details={t("home.kind")}
      actions={condensed && <ContactActions actions={listActions(contact, { place: true }, words)} />}
      data-home-row=""
    >
      <ProviderRowContact provider={contact} past={false} />
    </ContactRow>
  );
}
