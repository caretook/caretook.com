import type { MenuEntry } from "~/components/ui";
import type { ProviderRow } from "~/lib/providers/providers.sync";
import type { LocalTodo, TodoContact } from "~/lib/todos/todos.sync";

import { entryMembers, providerShell, todoPages } from "@caretook/data/i18n";
import { MessageSquare, Plus } from "lucide-react";
import { Link } from "react-router";
import { ProviderTypeIcon } from "~/components/providers/ProviderTypeIcon";
import { Button, Menu } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { firstNameOf } from "~/lib/care-groups/personName";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { isFax, phoneLabelText, smsHref } from "~/lib/providers/contactActions";
import { mayEditContact } from "~/lib/providers/contactAccess";
import { isProviderType, providerQuery, toProvider } from "~/lib/providers/providers.sync";
import { PROVIDER_SHEET_STATE } from "~/lib/providers/providerSheetLink";
import { useLiveRows } from "~/lib/sync/useLiveRows";

const NO_ROWS: ProviderRow[] = [];

/** The saved person a todo is assigned to: their kind's icon and name, a link to their page except for an easy role. */
export function TodoContactName({ contactId, contact }: { contactId: string; contact: TodoContact }) {
  const group = useGroup();
  return (
    <span className="flex min-w-0 items-center gap-2" data-todo-contact-name="">
      <ProviderTypeIcon type={isProviderType(contact.type) ? contact.type : "person"} className="size-7" />
      {group.easyRole ? (
        <span className="min-w-0 break-words">{contact.name}</span>
      ) : (
        <Link
          to={appUrls.provider(group.id, contactId)}
          className="link-hover min-w-0 rounded-sm break-words"
        >
          {contact.name}
        </Link>
      )}
    </span>
  );
}

/**
 * Under an open todo that a saved person has: that they won't see it here,
 * and "Text Dee", which opens the messages app with the todo written out (a
 * menu of their numbers when there are several). With no number to text, writers can add one.
 */
export function TodoContactReach({
  todo,
  contactId,
  due,
}: {
  todo: LocalTodo;
  contactId: string;
  due: string | null;
}) {
  const t = useText(entryMembers);
  const tTodo = useText(todoPages);
  const shell = useText(providerShell);
  const words = useWords();
  const group = useGroup();
  const query = providerQuery(contactId);
  const { rows, fresh } = useLiveRows<ProviderRow>(query.sql, query.params, NO_ROWS);
  const person = rows[0] ? toProvider(rows[0]) : null;
  if (!fresh || !person || person.deletedAt) return null;
  const name = firstNameOf(person.name);
  const message = due ? tTodo("page.text.due", { title: todo.title, due }) : todo.title;
  const numbers = person.phones.flatMap((phone, i) => {
    const href = isFax(phone, words) ? null : smsHref(phone.number, message);
    return href
      ? [
          {
            id: String(i),
            href,
            label: [phone.number.trim(), phoneLabelText(phone.label, words)].join(" ").trim(),
          },
        ]
      : [];
  });
  const only = numbers.length === 1 ? numbers[0] : undefined;
  const items: MenuEntry[] = numbers.map(({ id, href, label }) => ({
    id,
    label,
    icon: MessageSquare,
    // Not the item's `href`: a menu's links are the router's.
    onAction: () => window.location.assign(href),
  }));
  return (
    <div className="flex flex-col items-start gap-3" data-todo-contact="">
      <p className="text-muted text-sm">{t("assign.wontSee", { name })}</p>
      {only ? (
        <Button href={only.href} variant="outlined" icon={MessageSquare} data-todo-text="">
          {shell("text", { name })}
        </Button>
      ) : numbers.length ? (
        <Menu
          items={items}
          variant="outlined"
          icon={MessageSquare}
          placement="bottom start"
          width="lg"
          data-todo-text=""
        >
          {shell("text", { name })}
        </Menu>
      ) : (
        mayEditContact(group.role, group.userId, person) && (
          <Button
            to={appUrls.editProvider(group.id, person.id)}
            state={PROVIDER_SHEET_STATE}
            variant="outlined"
            icon={Plus}
            data-todo-add-phone=""
          >
            {t("assign.addPhone")}
          </Button>
        )
      )}
    </div>
  );
}
