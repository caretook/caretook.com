import type { ContactAction } from "~/lib/providers/contactActions";
import type { LocalProvider, ProviderRow } from "~/lib/providers/providers.sync";

import { common, profilePages, providerParts, providers } from "@caretook/data/i18n";
import { Pencil } from "lucide-react";
import { Fact, Facts } from "~/components/facts";
import { RecordLink } from "~/components/links";
import { ProviderTypeIcon } from "~/components/providers";
import { Button, Section, TEXT_CAP } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { allActions } from "~/lib/providers/contactActions";
import { placesOfQuery, toProviders } from "~/lib/providers/providers.sync";
import { PROVIDER_SHEET_STATE } from "~/lib/providers/providerSheetLink";
import { kindSet, saysRelationship } from "~/lib/providers/providerText";
import { useLiveQuery } from "~/lib/sync";
import { PhoneFact, Reach } from "./Reach";
import { useEmergencyPlace } from "./useEmergencyPlace";

const NO_ROWS: ProviderRow[] = [];

/**
 * A provider's facts, label over value: how they're related, their place among
 * the emergency contacts, where they work, their address, each
 * number (a mobile one can be texted too), email, website and hours, each
 * only when it's saved, with what it does at the row's end; then Edit for
 * whoever may (`canEdit`). Someone saved by name alone says what is missing, and the button
 * says Add details. A reader with nothing to read gets no section.
 */
export function ProviderDetails({ provider, canEdit }: { provider: LocalProvider; canEdit: boolean }) {
  const t = useText(providers);
  const parts = useText(providerParts);
  const shared = useText(common);
  const profile = useText(profilePages);
  const words = useWords();
  const place = useEmergencyPlace(provider);
  const relationship = saysRelationship(provider.type) ? provider.specialty : null;
  const { name, phones, address, email, website, hours, placeIds } = provider;
  const action = (kind: ContactAction["kind"]) =>
    allActions(provider, words).filter((each) => each.kind === kind);

  const some = !!(
    phones.length ||
    address ||
    email ||
    website ||
    hours ||
    placeIds.length ||
    relationship ||
    place
  );
  const nameAlone = !some && !kindSet(provider.type) && !provider.specialty;
  if (!some && !nameAlone && !canEdit) return null;
  return (
    <Section title={t("details.title")} id="details">
      {nameAlone && (
        <Facts>
          <Fact label={parts("form.kind")} wide data-detail="kind">
            <span className="text-muted">{parts("form.kindNotSet")}</span>
          </Fact>
          <Fact label={parts("form.phone")} wide data-detail="phone">
            <span className="text-muted">{t("details.noPhone")}</span>
          </Fact>
        </Facts>
      )}
      {some && (
        <Facts data-provider-details="">
          {relationship && (
            <Fact label={parts(`form.specialty.${provider.type}`)} wide data-detail="relationship">
              <span className={`block font-medium ${TEXT_CAP}`}>{relationship}</span>
            </Fact>
          )}
          {place && (
            <Fact label={profile("emergency.title")} wide data-detail="emergency">
              <span className="font-medium">{profile("emergency.place", place)}</span>
            </Fact>
          )}
          <WorksAt groupId={provider.groupId} providerIds={[provider.id]} />
          {address && (
            <Fact label={parts("form.address")} wide data-detail="address">
              <Reach actions={action("map")}>{address}</Reach>
            </Fact>
          )}
          <PhoneFact name={name} phones={phones} />
          {email && (
            <Fact label={parts("form.email")} wide data-detail="email">
              <Reach actions={action("email")}>{email}</Reach>
            </Fact>
          )}
          {website && (
            <Fact label={parts("form.website")} wide data-detail="website">
              <Reach actions={action("website")}>{website}</Reach>
            </Fact>
          )}
          {hours && (
            <Fact label={parts("form.hours")} wide data-detail="hours">
              <span className={`block font-medium ${TEXT_CAP}`}>{hours}</span>
            </Fact>
          )}
        </Facts>
      )}
      {canEdit && (
        <Button
          to={appUrls.editProvider(provider.groupId, provider.id)}
          // Closing the sheet comes back here.
          state={PROVIDER_SHEET_STATE}
          variant="outlined"
          size="sm"
          icon={Pencil}
          data-edit-details=""
        >
          {some ? shared("actions.edit") : t("details.add")}
        </Button>
      )}
    </Section>
  );
}

/** The live places they (a member: any of their contacts) work at, A to Z, each a link to its page with its kind's mark. */
export function WorksAt({ groupId, providerIds }: { groupId: string; providerIds: readonly string[] }) {
  const parts = useText(providerParts);
  const query = placesOfQuery(groupId, providerIds);
  const places = toProviders(useLiveQuery<ProviderRow>(query.sql, query.params, NO_ROWS));
  if (places.length === 0) return null;
  return (
    <Fact label={parts("form.worksAt")} wide data-detail="places">
      {places.map((place) => (
        <span key={place.id} className="flex min-h-11 items-center">
          <RecordLink
            to={appUrls.provider(groupId, place.id)}
            mark={<ProviderTypeIcon type={place.type} past={place.status === "past"} className="size-6" />}
            data-place-link=""
          >
            {place.name}
          </RecordLink>
        </span>
      ))}
    </Fact>
  );
}
