import type { CaringFor, WaitlistSource } from "@caretook/data/domain";
import type { WaitlistInviteState } from "@caretook/data/schema";
import { CARING_FOR_LABELS, dateTimeFormat } from "@caretook/data/domain";
import { Form } from "react-router";
import { Badge, Button } from "~/components/ui";
import { adminDay } from "../accountDisplay";

// The waitlist's rows: what each visitor typed, and when they joined. With
// `canInvite`, each row also has Send invite (posting to the page's action),
// and once invited the date, where the invite stands and Send again.

type Entry = {
  id: string;
  email: string;
  firstName: string | null;
  caringFor: CaringFor | null;
  heardFrom: string | null;
  source: WaitlistSource | null;
  createdAt: string;
  invitedAt: string | null;
  invite: WaitlistInviteState | null;
};

const INVITE_BADGES = {
  unused: { label: "Not used yet", tone: "neutral" },
  used: { label: "Used", tone: "success" },
  expired: { label: "Expired", tone: "warning" },
  revoked: { label: "Revoked", tone: "neutral" },
} as const satisfies Record<WaitlistInviteState, { label: string; tone: string }>;

const joined = (iso: string) =>
  dateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(
    new Date(iso),
  ) + " UTC";

/** The page, then any UTM values, as one line. */
const sourceText = (source: WaitlistSource | null) =>
  source
    ? [source.page, source.utmSource, source.utmMedium, source.utmCampaign, source.utmTerm, source.utmContent]
        .filter(Boolean)
        .join(" · ")
    : "";

/** Send invite, or once invited the date, the invite's state and Send again. */
function InviteCell({ entry, busy }: { entry: Entry; busy: boolean }) {
  return (
    <Form method="post" className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
      <input type="hidden" name="id" value={entry.id} />
      {entry.invitedAt && (
        <span className="text-muted text-xs whitespace-nowrap" data-invited={entry.invitedAt}>
          Invited {adminDay(entry.invitedAt)}
        </span>
      )}
      {entry.invitedAt && entry.invite && (
        <Badge tone={INVITE_BADGES[entry.invite].tone} data-invite={entry.invite}>
          {INVITE_BADGES[entry.invite].label}
        </Badge>
      )}
      <Button type="submit" size="sm" disabled={busy}>
        {entry.invitedAt ? "Send again" : "Send invite"}
        <span className="sr-only"> to {entry.email}</span>
      </Button>
    </Form>
  );
}

export function WaitlistTable({
  entries,
  canInvite = false,
  busy = false,
}: {
  entries: readonly Entry[];
  canInvite?: boolean;
  busy?: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="table" data-waitlist="">
        <thead>
          <tr>
            <th>Joined</th>
            <th>Email</th>
            <th>First name</th>
            <th>Cares for</th>
            <th>How they heard</th>
            <th>Source</th>
            {canInvite && (
              <th>
                <span className="sr-only">Invite</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <tr key={e.id} data-entry={e.email}>
              <td className="whitespace-nowrap">{joined(e.createdAt)}</td>
              <td className="break-all">{e.email}</td>
              <td>{e.firstName}</td>
              <td>{e.caringFor ? CARING_FOR_LABELS[e.caringFor] : ""}</td>
              <td className="whitespace-pre-line">{e.heardFrom}</td>
              <td>{sourceText(e.source)}</td>
              {canInvite && (
                <td>
                  <InviteCell entry={e} busy={busy} />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
