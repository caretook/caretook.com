import type { TFunction } from "i18next";
import type { Words } from "@caretook/data/i18n";
import type { LocalProvider } from "~/lib/providers/providers.sync";

import { providers } from "@caretook/data/i18n";
import { ACTION_ICONS, actionLinkProps } from "~/components/providers";
import { List, PRESS_BG, Section } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { allActions, callAction, phoneLabelText } from "~/lib/providers/contactActions";

/**
 * Every way to reach the provider, each with what it is under its value:
 * each number with its label, then email, address (maps) and website.
 */
const contactRows = (provider: LocalProvider, t: TFunction<"providers">, words: Words) => [
  ...provider.phones.flatMap((phone) => {
    const action = callAction(provider.name, phone, words);
    return action ? [{ action, caption: phoneLabelText(phone.label, words) || t("contact.phone") }] : [];
  }),
  ...allActions(provider, words).flatMap((action) =>
    action.kind === "call" ? [] : [{ action, caption: t(`contact.${action.kind}`) }],
  ),
];

/** The contact list: one link per way to reach them, named for what it does ("Call Dr. Alvarez, office"). */
export function ContactList({ provider }: { provider: LocalProvider }) {
  const t = useText(providers);
  const words = useWords();
  const rows = contactRows(provider, t, words);
  if (rows.length === 0) return null;
  return (
    <Section title={t("contact.title")} id="contact">
      <List label={t("contact.title")} data-contact-list="">
        {rows.map(({ action, caption }) => {
          const Icon = ACTION_ICONS[action.kind];
          return (
            <li key={`${action.kind}:${action.href}`}>
              <a
                href={action.href}
                data-action={action.kind}
                className={`hover:bg-base-200/50 ${PRESS_BG} flex items-center gap-3 px-3 py-2.5`}
                {...actionLinkProps(action)}
              >
                <Icon className="text-muted size-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="sr-only">{action.label}: </span>
                  <span className="block break-words whitespace-pre-line">{action.value}</span>
                  <span aria-hidden="true" className="text-muted block text-sm">
                    {caption}
                  </span>
                </span>
              </a>
            </li>
          );
        })}
      </List>
    </Section>
  );
}
