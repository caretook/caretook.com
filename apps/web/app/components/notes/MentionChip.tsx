import type { ReactNodeViewProps } from "@tiptap/react";

import { NodeViewWrapper } from "@tiptap/react";
import { createContext, useContext } from "react";
import { Link } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";

/** What a mention chip needs to know about the provider it names. */
export type MentionTarget = { name: string; deletedAt: string | null };

/** What a mention chip needs to know about the member it names. */
export type MentionMemberTarget = { name: string | null };

/**
 * The editor's providers by id, for its mention chips (current names, deleted
 * or not), the group's current members by user id, and whether the chips
 * link to the providers' pages.
 */
export const MentionTargets = createContext<{
  groupId: string;
  providers: ReadonlyMap<string, MentionTarget>;
  members: ReadonlyMap<string, MentionMemberTarget>;
  links: boolean;
}>({ groupId: "", providers: new Map(), members: new Map(), links: true });

/**
 * A mention in a live document. Its id is looked up among the providers,
 * then the members (ids are UUIDs, so they never clash). A provider shows
 * their current name from the local database (else the name it was typed
 * with), as a link to their page (as text when the editor's `links` is
 * off); a member shows their current name and opens nothing. An id in
 * neither (a provider this device doesn't have, a deleted one, a former
 * member) is greyed text (`data-mention-gone`).
 */
export function MentionChip({ node }: ReactNodeViewProps) {
  const { groupId, providers, members, links } = useContext(MentionTargets);
  const id = typeof node.attrs.id === "string" ? node.attrs.id : null;
  const label = typeof node.attrs.label === "string" ? node.attrs.label : "";
  const provider = id ? providers.get(id) : undefined;
  const member = id && !provider ? members.get(id) : undefined;
  const name = provider?.name ?? (member?.name || label);
  const gone = !id || (provider ? !!provider.deletedAt : !member);

  return (
    <NodeViewWrapper
      as="span"
      data-mention={id ?? ""}
      data-mention-gone={gone || undefined}
      contentEditable={false}
    >
      {member ? (
        <span className="bg-primary/10 rounded px-1 font-medium">{name}</span>
      ) : id && provider && !provider.deletedAt && !links ? (
        <span className="bg-primary/10 rounded px-1 font-medium">{name}</span>
      ) : id && provider && !provider.deletedAt ? (
        <Link
          to={appUrls.provider(groupId, id)}
          className="bg-primary/10 decoration-primary/60 rounded px-1 font-medium underline underline-offset-2"
        >
          {name}
        </Link>
      ) : (
        <span className="bg-base-200 text-faint rounded px-1">{name}</span>
      )}
    </NodeViewWrapper>
  );
}
