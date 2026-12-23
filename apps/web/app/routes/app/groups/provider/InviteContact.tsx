import type { LocalProvider } from "~/lib/providers/providers.sync";
import type { InviteActionResult } from "../settings/members/inviteApi";
import type { LinkActionResult, MadeLink } from "../settings/members/linkApi";
import type { InviteOptions, ShareOutcome } from "../settings/members/linkRules";

import { members } from "@caretook/data/i18n";
import { isManagerRole } from "@caretook/data/permissions";
import { isPersonType } from "@caretook/data/schema";
import { Clock, Copy, UserPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { type FetcherWithComponents, useFetcher } from "react-router";
import { canText, TextButton } from "~/components/contact/TextButton";
import { Button, ChoiceGroup, Message, Sheet, toast } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { rpc } from "~/lib/core/rpc";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { roleName } from "~/lib/care-groups/roleText";
import { onDemo } from "~/lib/marketing/noindex";
import { useOnline } from "~/lib/sync/useOnline";
import { CONTACT_FIELD } from "../settings/members/contactField";
import { FOR_USER_FIELD } from "../settings/members/forUser";
import { InviteRoleField } from "../settings/members/InviteRoleField";
import { emailInviteRoles, inviteRowId } from "../settings/members/invites";
import { LinkOutcome, linkUrlOf } from "../settings/members/InviteLinks";
import { EmailInviteForm } from "../settings/members/InviteSheet";
import { copyLinkText, linkRoles } from "../settings/members/linkRules";

/** What the server says of inviting them: which kinds are on, and the invite that waits. */
type Inviting = InviteOptions & { waiting: { id: string } | null };

/** How long until a failed ask is made again, and how many times it is. */
const RETRY_MS = 3_000;
const RETRIES = 3;

/**
 * Asked once the page is up, and again after `refresh`; null until it's
 * known. `made` is the invite the refresh follows: it waits, whatever becomes
 * of the ask. A failed ask leaves what is shown (the sheet with a link just
 * made stays open) and is made again a few times.
 */
const useInviting = (groupId: string, contactId: string, userId: string) => {
  const [inviting, setInviting] = useState<Inviting | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = (retries: number) =>
      void rpc.invite.forContact({ groupId, contactId }, { context: { forUser: userId } }).then(
        (found) => live && setInviting(found),
        () => {
          if (live && retries > 0) timer = setTimeout(() => ask(retries - 1), RETRY_MS);
        },
      );
    ask(RETRIES);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [groupId, contactId, userId, round]);
  const refresh = (made: string | undefined) => {
    if (made) setInviting((known) => known && { ...known, waiting: { id: made } });
    setRound((n) => n + 1);
  };
  return { inviting, refresh };
};

/**
 * Invite, on the page of a saved person who isn't a member (owners and
 * admins, online): by email, or by a link for them alone that you text from
 * your own phone. Joining makes them this person. While one waits, "Invited"
 * stands here and leads to it on the Members page.
 */
export function InviteContact({ provider }: { provider: LocalProvider }) {
  const { role } = useGroup();
  const online = useOnline();
  if (!online || !isManagerRole(role) || !isPersonType(provider.type) || provider.memberId || onDemo())
    return null;
  return <Inviter provider={provider} />;
}

function Inviter({ provider }: { provider: LocalProvider }) {
  const t = useText(members);
  const { id: groupId, userId } = useGroup();
  const { inviting, refresh } = useInviting(groupId, provider.id, userId);
  const [open, setOpen] = useState(false);
  const email = useFetcher<InviteActionResult>();
  const link = useFetcher<LinkActionResult>();

  // Each answer is taken once: sent closes the sheet, made keeps it open on the link.
  const answer = email.data?.ok ? email.data : link.data?.ok ? link.data : null;
  const [taken, setTaken] = useState(answer);
  if (answer && answer !== taken) {
    setTaken(answer);
    refresh("link" in answer ? answer.link?.id : "inviteId" in answer ? answer.inviteId : undefined);
    if ("sentTo" in answer) setOpen(false);
  }
  const sentTo = email.data?.ok ? email.data.sentTo : undefined;
  useEffect(() => {
    if (sentTo) toast({ message: t("invite.sent", { email: sentTo }) });
  }, [sentTo, t]);

  if (!inviting) return null;
  const { waiting, emailInvites, linkInvites } = inviting;
  if (!waiting && !emailInvites && !linkInvites) return null;
  return (
    <>
      {waiting ? (
        <Button
          to={`${appUrls.groupSettings(groupId, "members")}#${inviteRowId(waiting.id)}`}
          variant="outlined"
          size="sm"
          icon={Clock}
          data-invited=""
        >
          {t("contact.invited")}
        </Button>
      ) : (
        <Button
          variant="outlined"
          size="sm"
          icon={UserPlus}
          onClick={() => setOpen(true)}
          data-invite-contact=""
        >
          {t("contact.invite")}
        </Button>
      )}
      {open && (
        <InviteContactSheet
          provider={provider}
          options={inviting}
          email={email}
          link={link}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

const HOW = ["email", "link"] as const;

function InviteContactSheet({
  provider,
  options,
  email,
  link,
  onClose,
}: {
  provider: LocalProvider;
  options: InviteOptions;
  email: FetcherWithComponents<InviteActionResult>;
  link: FetcherWithComponents<LinkActionResult>;
  onClose: () => void;
}) {
  const t = useText(members);
  const { role, userId } = useGroup();
  const ways = HOW.filter((way) => (way === "email" ? options.emailInvites : options.linkInvites));
  // Someone with a number and no address is texted.
  const first = provider.phones.length > 0 && !provider.email ? "link" : "email";
  const [chosen, setChosen] = useState<(typeof HOW)[number]>(first);
  const way = ways.includes(chosen) ? chosen : ways[0];
  // The link made in this sheet; one made before it was opened isn't shown again.
  const [before] = useState(link.data);
  const made = link.data !== before && link.data?.ok ? link.data.link : undefined;
  return (
    <Sheet
      guardChanges={!made}
      isOpen
      onOpenChange={(next) => !next && onClose()}
      title={t("contact.title", { name: provider.name })}
    >
      <div className="space-y-3" data-invite-contact-sheet={way}>
        {ways.length > 1 && !made && (
          <ChoiceGroup
            name="how"
            label={t("contact.how")}
            options={ways.map((value) => ({
              value,
              label: t(value === "email" ? "contact.byEmail" : "contact.byLink"),
            }))}
            value={way ?? null}
            onChange={setChosen}
          />
        )}
        {way === "email" && !made ? (
          <EmailInviteForm
            userId={userId}
            roles={emailInviteRoles(role)}
            fetcher={email}
            contact={{ id: provider.id, email: provider.email }}
          />
        ) : (
          <LinkForThem provider={provider} days={options.link.defaultDays} link={link} made={made} />
        )}
      </div>
    </Sheet>
  );
}

/** The button pressed goes with the form: focus stays in the sheet, so Escape still closes it. */
const takeFocus = (el: HTMLElement | null) => el?.focus();

/** A link for them alone: its role, then, once it's made, Text it and Copy. */
function LinkForThem({
  provider,
  days,
  link,
  made,
}: {
  provider: LocalProvider;
  days: number;
  link: FetcherWithComponents<LinkActionResult>;
  made: MadeLink | undefined;
}) {
  const t = useText(members);
  const words = useWords();
  const format = useFormat();
  const group = useGroup();
  const [outcome, setOutcome] = useState<ShareOutcome | null>(null);
  const busy = link.state !== "idle";
  const { submitOnce } = useSaveOnce(link.state, link.data);
  const result = busy ? undefined : link.data;
  const refused = result && !result.ok ? result : null;
  const intro = <p className="text-muted text-sm">{t("contact.linkIntro", { name: provider.name, days })}</p>;
  if (!made)
    return (
      <link.Form method="post" className="space-y-2" onSubmit={submitOnce()}>
        <input type="hidden" name="intent" value="createLink" />
        <input type="hidden" name={FOR_USER_FIELD} value={group.userId} />
        <input type="hidden" name={CONTACT_FIELD} value={provider.id} />
        <input type="hidden" name="expiresInDays" value={days} />
        {intro}
        <InviteRoleField
          roles={linkRoles(group.role)}
          initial="viewer"
          error={refused?.issues.find(({ path }) => path === "role")?.message}
        />
        {refused && !refused.issues.length && <Message tone="error">{refused.error}</Message>}
        <Button type="submit" variant="primary" block busy={busy} busyLabel={t("link.creating")}>
          {t("link.submit")}
        </Button>
      </link.Form>
    );
  const url = linkUrlOf(made.token);
  const message = `${t("link.shareText", { group: group.displayName })} ${url}`;
  return (
    <div ref={takeFocus} tabIndex={-1} className="space-y-3 outline-none" data-contact-link="">
      {intro}
      <div className="flex flex-wrap gap-2">
        {canText(provider.phones) && (
          <TextButton phones={provider.phones} message={message} data-text-link="">
            {t("contact.textIt")}
          </TextButton>
        )}
        <Button
          variant="outlined"
          icon={Copy}
          onClick={() => void copyLinkText(navigator, url).then(setOutcome)}
          data-copy-link=""
        >
          {t("link.copy")}
        </Button>
      </div>
      <LinkOutcome
        outcome={outcome}
        url={url}
        role={roleName(made.role, words).toLocaleLowerCase(format.locale)}
        onDone={() => setOutcome(null)}
      />
    </div>
  );
}
