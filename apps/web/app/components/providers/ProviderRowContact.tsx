import type { ContactDetail } from "~/lib/providers/contactActions";
import type { LocalProvider } from "~/lib/providers/providers.sync";

import { GHOST_BG } from "~/components/ui";
import { ACTION_ICONS, actionLinkProps } from "./ContactActions";
import { useWords } from "~/lib/i18n/useWords";
import { rowContact } from "~/lib/providers/contactActions";

/**
 * A Full row's contact line (B-940): the first number and the address as
 * readable links (to read aloud to a front desk), then an email icon link, its icon drawn as theirs are.
 * Each sits above the row's stretched name link (`relative z-10`), is at
 * least 44px tall, and wraps rather than truncates. Nothing when there's
 * nothing to reach.
 */
export function ProviderRowContact({ provider, past }: { provider: LocalProvider; past: boolean }) {
  const { call, map, email } = rowContact(provider, useWords());
  if (!call && !map && !email) return null;
  return (
    <ul
      className={`flex min-w-0 flex-wrap items-center gap-x-3 text-sm ${past ? "text-faint" : "text-muted"}`}
      data-row-contact
    >
      {call && <DetailLink detail={call} />}
      {map && <DetailLink detail={map} />}
      {email && (
        <li>
          <a
            href={email.href}
            aria-label={email.label}
            title={email.label}
            className={`rounded-field relative z-10 inline-flex size-11 items-center justify-center ${GHOST_BG}`}
            data-action="email"
          >
            <ACTION_ICONS.email className="size-3.5 shrink-0 opacity-70" aria-hidden="true" />
          </a>
        </li>
      )}
    </ul>
  );
}

function DetailLink({ detail: { action, text, caption } }: { detail: ContactDetail }) {
  const Icon = ACTION_ICONS[action.kind];
  return (
    <li className="flex max-w-full min-w-0">
      <a
        href={action.href}
        data-action={action.kind}
        className="relative z-10 inline-flex min-h-11 max-w-full min-w-0 items-center gap-1.5 hover:underline"
        {...actionLinkProps(action)}
      >
        <Icon className="size-3.5 shrink-0 opacity-70" aria-hidden="true" />
        <span className="sr-only">{action.label}: </span>
        <span className="min-w-0 [overflow-wrap:anywhere]">{text}</span>
        {caption && (
          <span aria-hidden="true" className="text-faint shrink-0 text-xs">
            {caption}
          </span>
        )}
      </a>
    </li>
  );
}
