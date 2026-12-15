import type { TFunction } from "i18next";
import type { ReactNode } from "react";
import type { ConnectGroup, ConnectSuccessData, OffGroup } from "~/.server/connectors";
import type { ConnectorScope } from "@caretook/data/schema";

import { useEffect, useId, useRef, useState } from "react";
import { Form, useNavigation } from "react-router";
import { common, connectPage, consents } from "@caretook/data/i18n";
import { isOwnerRole, isWriterRole } from "@caretook/data/permissions";
import { AskOwners } from "~/components/connectors/ask";
import { Button, Card, CheckField, ChoiceGroup, LINK, Message, Notice } from "~/components/ui/plain";
import { appUrls } from "~/lib/app-shell/appUrls";
import { CONNECT_RETURN_DELAY_MS } from "~/lib/connectors/connectSuccess";
import { RichText } from "~/lib/i18n/RichText";
import { useText } from "~/lib/i18n/useText";

// /connect's parts: the card, the consent form, its two dead ends, and the
// success step.

/** The three things to ask first, in order: reads, so they work for a viewer's connection too. */
const EXAMPLE_KEYS = ["catchUp", "dosesDue", "comingUp"] as const;

export function ConnectCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-8">
      <Card className="w-full max-w-md">
        <h1 className="text-2xl font-semibold">{title}</h1>
        {children}
      </Card>
    </main>
  );
}

/** Cancel: back to the assistant, nothing connected. */
function CancelButton({ disabled }: { disabled?: boolean }) {
  const tc = useText(common);
  return (
    <Button type="submit" name="intent" value="cancel" formNoValidate variant="ghost" disabled={disabled}>
      {tc("kit.cancel")}
    </Button>
  );
}

export function ConnectInvalid() {
  const t = useText(connectPage);
  return (
    <ConnectCard title={t("invalid.title")}>
      <p className="text-sm">{t("invalid.message")}</p>
    </ConnectCard>
  );
}

const groupLabel = (t: TFunction<"connectPage">, group: { name: string; recipientName: string | null }) =>
  group.recipientName && group.recipientName !== group.name
    ? t("groupWithRecipient", { name: group.name, recipient: group.recipientName })
    : group.name;

/**
 * None of the member's groups allow assistants: each group with the switch
 * off, where a member who isn't an owner asks its owners and
 * an owner gets a link to turn it on.
 */
export function NoEligibleGroups({
  userId,
  offGroups,
  error,
}: {
  userId: string;
  offGroups: OffGroup[];
  error?: string;
}) {
  const t = useText(connectPage);
  return (
    <Form method="post" className="space-y-4" data-no-groups="">
      {error && <Message tone="error">{error}</Message>}
      <Notice>{t("none.notice")}</Notice>
      {offGroups.length > 0 && (
        <ul className="divide-base-300 divide-y">
          {offGroups.map((group) => (
            <li key={group.id} className="space-y-2 py-3" data-off-group={group.id}>
              <p className="font-medium">{groupLabel(t, group)}</p>
              {isOwnerRole(group.role) ? (
                <p className="text-sm">
                  <RichText
                    of={connectPage}
                    k="none.owner"
                    parts={{
                      // eslint-disable-next-line jsx-a11y/anchor-has-content -- RichText puts the sentence's words inside.
                      turnOn: <a href={appUrls.groupSettings(group.id, "assistants")} className={LINK} />,
                    }}
                  />
                </p>
              ) : (
                <AskOwners groupId={group.id} askedAt={group.askedAt} userId={userId} />
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-end">
        <CancelButton />
      </div>
    </Form>
  );
}

/** Why a ticked group offers reading only: its owner set it, the member is a viewer, or the client asked only to read. */
function ReadOnlyNote({ group }: { group: ConnectGroup }) {
  const t = useText(connectPage);
  return (
    <p className="text-muted text-sm" data-read-only="">
      {group.readOnlyByOwner
        ? t("scope.readOnlyByOwner")
        : !isWriterRole(group.role)
          ? t("readOnly.viewer")
          : t("readOnly.asked")}
    </p>
  );
}

/**
 * One eligible group: its tick (a repeated `groupId`) and, once ticked, what
 * the assistant may do there (`scope:<groupId>`; a viewer reads only).
 */
function GroupTick({
  group,
  ticked,
  onTick,
  scope,
  onScope,
}: {
  group: ConnectGroup;
  ticked: boolean;
  onTick: (ticked: boolean) => void;
  scope: ConnectorScope;
  onScope: (scope: ConnectorScope) => void;
}) {
  const t = useText(connectPage);
  const widest = group.scopes.at(-1) ?? "read";
  return (
    <li className="space-y-2 py-3" data-connect-group={group.id}>
      <CheckField
        name="groupId"
        value={group.id}
        checked={ticked}
        onChange={(e) => onTick(e.currentTarget.checked)}
        label={<span className="font-medium">{groupLabel(t, group)}</span>}
      />
      {ticked && (
        <div className="space-y-2 ps-8">
          <ChoiceGroup
            name={`scope:${group.id}`}
            label={t("scopeLabel")}
            options={group.scopes.map((s) => ({ value: s, label: t(`scope.${s}`) }))}
            value={group.scopes.includes(scope) ? scope : "read"}
            onChange={onScope}
          />
          {widest === "read" && <ReadOnlyNote group={group} />}
        </div>
      )}
    </li>
  );
}

/**
 * Tick the groups to connect (a lone group comes ticked), what the
 * assistant may do in each, and agree; Connect stays disabled until a group
 * and the consent are ticked. The form names `userId`, the user the page was
 * loaded for: the server connects nothing once someone else is signed in.
 * The consent is `consents.connector`, the words of the version the server records.
 */
export function ConnectConsent({
  userId,
  groups,
  error,
}: {
  userId: string;
  groups: ConnectGroup[];
  error?: string;
}) {
  const t = useText(connectPage);
  const tc = useText(consents);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(
    () => new Set(groups.length === 1 ? [groups[0]!.id] : []),
  );
  const [scopes, setScopes] = useState<Readonly<Record<string, ConnectorScope>>>({});
  const [agreed, setAgreed] = useState(false);
  const busy = useNavigation().state !== "idle";
  const groupsLabel = useId();

  const tick = (id: string, on: boolean) =>
    setTicked((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <Form method="post" className="space-y-4" data-connect-form="">
      <input type="hidden" name="forUser" value={userId} />
      <div role="group" aria-labelledby={groupsLabel}>
        <span id={groupsLabel} className="text-sm font-medium">
          {t("groups")}
        </span>
        <ul className="divide-base-300 divide-y">
          {groups.map((group) => (
            <GroupTick
              key={group.id}
              group={group}
              ticked={ticked.has(group.id)}
              onTick={(on) => tick(group.id, on)}
              scope={scopes[group.id] ?? "read"}
              onScope={(scope) => setScopes((prev) => ({ ...prev, [group.id]: scope }))}
            />
          ))}
        </ul>
      </div>
      <CheckField
        className="text-sm"
        name="consent"
        checked={agreed}
        onChange={(e) => setAgreed(e.currentTarget.checked)}
        label={tc("connector")}
      />
      {error && <Message tone="error">{error}</Message>}
      <div className="flex justify-end gap-2">
        <CancelButton disabled={busy} />
        <Button
          type="submit"
          name="intent"
          value="connect"
          variant="primary"
          disabled={!agreed || ticked.size === 0}
          busy={busy}
          busyLabel={t("connecting")}
        >
          {t("connect")}
        </Button>
      </div>
    </Form>
  );
}

/**
 * Back to the assistant, with the code. A plain navigation: CSP's
 * `form-action 'self'` would block a form's redirect to another origin, so
 * the action answers with the URL and the page goes there. An object, so the
 * component tests can stand in for it.
 */
export const connectReturn = {
  go: (url: string) => window.location.assign(url),
};

/**
 * After Connect: what was connected, three things to ask first, and Return.
 * It returns on its own after a few seconds; Return goes at once.
 */
export function ConnectSuccess({ connected }: { connected: ConnectSuccessData }) {
  const t = useText(connectPage);
  const [returning, setReturning] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const { redirect, clientName } = connected;

  const goBack = () => {
    clearTimeout(timer.current);
    setReturning(true);
    connectReturn.go(redirect);
  };

  useEffect(() => {
    timer.current = setTimeout(() => {
      setReturning(true);
      connectReturn.go(redirect);
    }, CONNECT_RETURN_DELAY_MS);
    return () => clearTimeout(timer.current);
  }, [redirect]);

  return (
    <div className="space-y-4" data-connect-success="">
      <p className="text-sm">{t("success.tryAsking", { client: clientName })}</p>
      <ul className="list-disc space-y-1 pl-5 text-sm" data-connect-examples="">
        {EXAMPLE_KEYS.map((key) => (
          <li key={key}>{t(`success.examples.${key}`)}</li>
        ))}
      </ul>
      <p role="status" className="text-muted text-sm">
        {returning
          ? t("success.returning", { client: clientName })
          : t("success.returningIn", {
              client: clientName,
              count: Math.round(CONNECT_RETURN_DELAY_MS / 1000),
            })}
      </p>
      <div className="flex justify-end">
        <Button variant="primary" onClick={goBack} disabled={returning}>
          {t("success.return", { client: clientName })}
        </Button>
      </div>
    </div>
  );
}
