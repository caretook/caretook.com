import type { ShouldRevalidateFunctionArgs } from "react-router";
import type { Route } from "./+types/route";

import { loadConnect, submitConnect } from "~/.server/connectors";
import { connectPage } from "@caretook/data/i18n";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { RichText } from "~/lib/i18n/RichText";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import {
  ConnectCard,
  ConnectConsent,
  ConnectInvalid,
  ConnectSuccess,
  NoEligibleGroups,
} from "./ConnectConsent";

// /connect (web only): the consent step of connecting a
// member's own AI assistant. Better Auth's OAuth plugin sends the member
// here with a signed query; signed out, they sign in first and come back.
// They tick one or more care groups (only groups whose owners turned
// Assistants on), what the assistant may do in each (by their role), and
// tick the consent; Connect records a grant per group and shows the success step, which returns them to the
// assistant with a code; Cancel returns them with nothing connected. With no
// group allowing assistants, it lists the member's groups with the switch
// off, each with "Ask owners to turn this on" for non-owners.

export const meta = () => [
  { title: pageTitle(textOf(connectPage)("title")) },
  { name: "robots", content: "noindex" },
];

export const loader = ({ request }: Route.LoaderArgs) => loadConnect(request);

export const action = async ({ request }: Route.ActionArgs) =>
  submitConnect(request, await request.formData());

/** After Connect, the success step needs nothing more from the server: skip reloading the consent page. */
export const shouldRevalidate = ({ actionResult, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) =>
  actionResult && typeof actionResult === "object" && "connected" in actionResult
    ? false
    : defaultShouldRevalidate;

export default function Connect({ loaderData, actionData }: Route.ComponentProps) {
  const t = useText(connectPage);
  // A refusal by key, in the page's language; a service's message as it came.
  const error =
    actionData && "refused" in actionData
      ? actionData.refused === "otherUser"
        ? t("refused.otherUser", { name: actionData.name })
        : t(`refused.${actionData.refused}`)
      : actionData && "error" in actionData
        ? actionData.error
        : undefined;
  if (actionData && "connected" in actionData) {
    return (
      <ConnectCard title={t("success.title", { group: actionData.connected.groupName })}>
        <ConnectSuccess connected={actionData.connected} />
      </ConnectCard>
    );
  }
  if (loaderData.state === "invalid") return <ConnectInvalid />;
  const { userId, client, groups, offGroups } = loaderData;
  return (
    <ConnectCard title={t("heading", { client: client.name })}>
      <p className="text-sm">
        <RichText
          of={connectPage}
          k="intro"
          parts={{ client: <strong />, host: <strong data-redirect-host="" /> }}
          values={{ client: client.name, host: client.redirectHost }}
        />
      </p>
      {/* Keyed by user: what one ticked and agreed to is never another's. */}
      {groups.length ? (
        <ConnectConsent key={userId} userId={userId} groups={groups} error={error} />
      ) : (
        <NoEligibleGroups key={userId} userId={userId} offGroups={offGroups} error={error} />
      )}
    </ConnectCard>
  );
}
