import type { LocalProvider } from "~/lib/providers/providers.sync";

import { ProviderCard } from "./ProviderCard";
import { ProviderRowContact } from "./ProviderRowContact";

/**
 * A provider in the directory (and the setup page's added list): the shared
 * `ProviderCard`. Full (the fuller item, B-940): what they are and the
 * badges, then `ProviderRowContact` (the first number and the address as
 * readable links and an email button). Condensed (the directory's default,
 * B-909): the name and a quiet word, then a line with the badges and tags
 * when it has any, and call (a place: directions too) on the right. Tags as `QuickTags` in both.
 */
export function ProviderListItem({
  provider,
  places,
  tags,
  condensed = false,
}: {
  provider: LocalProvider;
  /** Its places' names, joined (`placeNames`). */
  places: string | null;
  tags?: readonly { id: string; name: string }[];
  condensed?: boolean;
}) {
  if (condensed) return <ProviderCard provider={provider} look="condensed" tags={tags} />;
  return (
    <ProviderCard
      provider={provider}
      look="full"
      places={places}
      tags={tags}
      contact={<ProviderRowContact provider={provider} past={provider.status === "past"} />}
    />
  );
}
