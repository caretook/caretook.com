import type { InviteActionResult } from "./inviteApi";
import type { LinkActionResult } from "./linkApi";
import type { InviteOptions, LinkRow, ShareOutcome } from "./linkRules";

import { members } from "@caretook/data/i18n";
import { Copy, Link2, Share2 } from "lucide-react";
import { ORPCError } from "@orpc/client";
import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { SettingsList } from "~/components/settings";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  List,
  ListRow,
  Message,
  Notice,
  Sheet,
  useHelp,
} from "~/components/ui";
import { accountUrls } from "~/lib/auth/accountUrls";
import { checkSessionNow } from "~/lib/auth/session";
import { twoFactorRefusal } from "~/lib/core/api";
import { rpc } from "~/lib/core/rpc";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { FOR_USER_FIELD } from "./forUser";
import {
  copyLinkText,
  DEFAULT_INVITE_OPTIONS,
  inviteLinkUrl,
  LINK_TTL_MIN_DAYS,
  linkActive,
  linkRoles,
  linkStatusLine,
  shareLinkText,
} from "./linkRules";
import { RoleHelpButton, RoleHelpPanel } from "./RoleHelp";
import { RoleOptions } from "./RoleOptions";
import { roleAbout, roleName } from "~/lib/care-groups/roleText";

// The Members page's invite links (owners and admins, online): "Create a
// link" (a role of caretaker, viewer or an easy role, how long it works, and an optional
// number of uses) and the list of links, each with Copy, Share, its uses
// and Revoke. Anyone with a link can ask to join; an owner or admin
// approves each request (JoinRequests).

export function CreateLinkButton({
  userId,
  myRole,
  online,
  options = DEFAULT_INVITE_OPTIONS,
}: {
  /** Whom the page was loaded for: each call names them. */
  userId: string;
  myRole: string | null;
  online: boolean;
  /** Whether links are switched on, and the limits a new one follows (admin settings). */
  options?: InviteOptions;
}) {
  const t = useText(members);
  const words = useWords();
  const limits = options.link;
  const roles = linkRoles(myRole);
  const [open, setOpen] = useState(false);
  const roleHelp = useHelp();
  const [role, setRole] = useState("viewer");
  const fetcher = useFetcher<LinkActionResult>();
  const busy = fetcher.state !== "idle";
  const { submitOnce } = useSaveOnce(fetcher.state, fetcher.data);
  const result = busy ? undefined : fetcher.data;
  const created = result?.ok && result.created;

  // Made: close the sheet (once per result); the new link shows in the list.
  const [handled, setHandled] = useState<LinkActionResult | undefined>(undefined);
  if (created && result !== handled) {
    setHandled(result);
    setOpen(false);
    roleHelp.close();
  }

  if (!roles.length) return null;
  const issue = (path: string) =>
    result && !result.ok ? result.issues.find((i) => i.path === path)?.message : undefined;

  return (
    <div data-link-controls="" className="space-y-2">
      <Button
        variant="outlined"
        size="sm"
        icon={Link2}
        disabled={!online || !options.linkInvites}
        aria-describedby={online && !options.linkInvites ? "links-unavailable" : undefined}
        onClick={() => setOpen(true)}
      >
        {t("link.button")}
      </Button>
      {online && !options.linkInvites && (
        <p id="links-unavailable" className="text-muted text-sm">
          {t("link.unavailable")}
        </p>
      )}
      {created && !open && <Notice tone="success">{t("link.created")}</Notice>}
      {open && (
        <Sheet
          guardChanges
          isOpen
          onOpenChange={(next) => {
            setOpen(next);
            if (!next) roleHelp.close();
            // A discarded role doesn't come back with the next open.
            if (!next) setRole("viewer");
          }}
          title={t("link.title")}
        >
          <fetcher.Form method="post" className="space-y-2" data-link-sheet="" onSubmit={submitOnce()}>
            <input type="hidden" name="intent" value="createLink" />
            <input type="hidden" name={FOR_USER_FIELD} value={userId} />
            <p className="text-muted text-sm">{t("link.intro")}</p>
            <Field
              kind="select"
              label={t("roleField")}
              labelAside={<RoleHelpButton help={roleHelp} />}
              help={roleAbout(role, words)}
              error={issue("role")}
            >
              {(control) => (
                <select
                  {...control}
                  name="role"
                  value={role}
                  onChange={(event) => setRole(event.target.value)}
                >
                  <RoleOptions roles={roles} />
                </select>
              )}
            </Field>
            <RoleHelpPanel help={roleHelp} />
            <Field
              kind="input"
              label={t("link.days")}
              help={t("link.daysHelp", { min: LINK_TTL_MIN_DAYS, max: limits.maxDays })}
              error={issue("expiresInDays")}
            >
              {(control) => (
                <input
                  {...control}
                  type="number"
                  inputMode="numeric"
                  name="expiresInDays"
                  min={LINK_TTL_MIN_DAYS}
                  max={limits.maxDays}
                  defaultValue={limits.defaultDays}
                  required
                />
              )}
            </Field>
            <Field
              kind="input"
              label={t("link.maxUses")}
              help={t("link.maxUsesHelp")}
              error={issue("maxUses")}
            >
              {(control) => (
                <input
                  {...control}
                  type="number"
                  inputMode="numeric"
                  name="maxUses"
                  min={1}
                  max={limits.maxUses}
                  placeholder={t("link.noLimit")}
                />
              )}
            </Field>
            {result && !result.ok && !result.issues.length && <Message tone="error">{result.error}</Message>}
            <Button type="submit" variant="primary" block busy={busy} busyLabel={t("link.creating")}>
              {t("link.submit")}
            </Button>
          </fetcher.Form>
        </Sheet>
      )}
    </div>
  );
}

/** The group's links that haven't been revoked: active ones to copy or share, and closed ones to clear away. */
export function InviteLinks({
  userId,
  links,
  groupName,
}: {
  userId: string;
  links: LinkRow[];
  groupName: string;
}) {
  const t = useText(members);
  const [revoking, setRevoking] = useState<LinkRow | null>(null);
  const revokeFetcher = useFetcher<InviteActionResult>();
  const confirmRevoke = () => {
    if (!revoking) return;
    void revokeFetcher.submit(
      { intent: "revokeInvite", inviteId: revoking.id, [FOR_USER_FIELD]: userId },
      { method: "post" },
    );
    setRevoking(null);
  };
  const revokeResult = revokeFetcher.state === "idle" ? revokeFetcher.data : undefined;

  return (
    <SettingsList title={t("link.listTitle")} data-invite-links="">
      {links.length ? (
        <List>
          {links.map((link) => (
            <InviteLink
              key={link.id}
              userId={userId}
              link={link}
              groupName={groupName}
              revoking={revokeFetcher.state !== "idle" && revokeFetcher.formData?.get("inviteId") === link.id}
              onRevoke={() => setRevoking(link)}
            />
          ))}
        </List>
      ) : (
        <EmptyState>{t("link.empty")}</EmptyState>
      )}
      {revokeResult && !revokeResult.ok && <Message tone="error">{revokeResult.error}</Message>}
      <ConfirmDialog
        open={!!revoking}
        title={t("link.revokeConfirm")}
        confirmLabel={t("link.revoke")}
        onConfirm={confirmRevoke}
        onClose={() => setRevoking(null)}
      />
    </SettingsList>
  );
}

/**
 * An active link's URL, fetched once it's on screen (`invite.copyLink`), so
 * Copy and Share run straight from the tap: browsers allow the share sheet
 * and the clipboard only within a tap. The call names the user; refused as
 * signed out, it asks who is signed in (once, not each time), and someone
 * else's session replaces the page. `failed` is what to say when it can't be fetched.
 */
const useLinkUrl = (userId: string, link: LinkRow) => {
  const active = linkActive(link);
  const [url, setUrl] = useState<string | null>(null);
  /** Why it couldn't be fetched: the refusal's own words, or none (then the screen says so). */
  const [failed, setFailed] = useState<{ message: string | null } | null>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (!active) return;
    let live = true;
    rpc.invite.copyLink({ id: link.id }, { context: { forUser: userId } }).then(
      ({ token }) => {
        if (!live) return;
        // Native apps share the web link, not `capacitor://localhost`.
        const origin = import.meta.env.VITE_API_ORIGIN || window.location.origin;
        setUrl(inviteLinkUrl(origin, accountUrls.invite(token)));
      },
      (e: unknown) => {
        if (!live) return;
        setFailed({ message: twoFactorRefusal(e) });
        if (asked.current || !(e instanceof ORPCError) || e.code !== "UNAUTHORIZED") return;
        asked.current = true;
        void checkSessionNow(userId);
      },
    );
    return () => {
      live = false;
    };
  }, [active, link.id, userId]);
  return { url, failed };
};

function InviteLink({
  userId,
  link,
  groupName,
  revoking,
  onRevoke,
}: {
  userId: string;
  link: LinkRow;
  groupName: string;
  revoking: boolean;
  onRevoke: () => void;
}) {
  const t = useText(members);
  const words = useWords();
  const format = useFormat();
  const active = linkActive(link);
  const { url, failed } = useLinkUrl(userId, link);
  const [outcome, setOutcome] = useState<ShareOutcome | null>(null);
  const role = roleName(link.role, words);
  const label = t("link.name", { role });
  // Inside a sentence the role reads in lower case ("Copy the owner link").
  const inSentence = role.toLocaleLowerCase(format.locale);

  // "Link copied" fades after a moment; a failure stays so the link can be copied by hand.
  useEffect(() => {
    if (outcome !== "copied" && outcome !== "shared") return;
    const t = setTimeout(() => setOutcome(null), 2500);
    return () => clearTimeout(t);
  }, [outcome]);

  const copy = () => url && void copyLinkText(navigator, url).then(setOutcome);
  const share = () =>
    url &&
    void shareLinkText(navigator, {
      title: t("link.shareTitle"),
      text: t("link.shareText", { group: groupName }),
      url,
    }).then(setOutcome);

  return (
    <ListRow data-invite-link={link.id} data-link-state={link.state} className="space-y-1">
      {/* The details take the card's width; the actions go below them on a phone, beside them from 28rem (B-843). */}
      <div className="flex items-start gap-3">
        <Link2 aria-hidden="true" className="text-faint mt-0.5 size-5 shrink-0" />
        <div className="@container min-w-0 flex-1">
          <div className="flex flex-col gap-2 @md:flex-row @md:items-center">
            <div className="min-w-0 flex-1 wrap-anywhere" data-link-details="">
              <p className="font-medium">{label}</p>
              <p className="text-muted text-sm" data-link-uses="">
                {linkStatusLine(link, undefined, words)}
                {link.sentBy?.name ? ` · ${t("history.madeBy", { name: link.sentBy.name })}` : ""}
              </p>
            </div>
            <div data-link-actions="" className="flex shrink-0 flex-wrap items-center gap-2">
              {active && (
                <>
                  <Button
                    size="sm"
                    icon={Copy}
                    disabled={!url || revoking}
                    aria-label={t("link.copyLabel", { role: inSentence })}
                    onClick={copy}
                  >
                    {t("link.copy")}
                  </Button>
                  <Button
                    size="sm"
                    icon={Share2}
                    disabled={!url || revoking}
                    aria-label={t("link.shareLabel", { role: inSentence })}
                    onClick={share}
                  >
                    {t("link.share")}
                  </Button>
                </>
              )}
              <Button
                variant="ghost"
                size="sm"
                busy={revoking}
                busyLabel={t("link.revoking")}
                aria-label={t("link.revokeLabel", { role: inSentence })}
                onClick={onRevoke}
              >
                {t("link.revoke")}
              </Button>
            </div>
          </div>
        </div>
      </div>
      <Message tone="success">
        {outcome === "copied" ? t("link.copied") : outcome === "shared" ? t("link.shared") : null}
      </Message>
      {outcome === "failed" && url && (
        <div className="text-sm">
          <p>{t("link.copyFailed")}</p>
          <input
            readOnly
            aria-label={t("link.field", { role: inSentence })}
            value={url}
            onFocus={(e) => e.currentTarget.select()}
            className="input input-sm mt-1 w-full"
          />
        </div>
      )}
      {failed && <Message tone="error">{failed.message ?? t("link.notLoaded")}</Message>}
    </ListRow>
  );
}
