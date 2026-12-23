import type { ProviderPhone } from "@caretook/data/schema";
import type { ReactNode } from "react";
import type { MenuEntry } from "~/components/ui";

import { MessageSquare } from "lucide-react";
import { Button, Menu } from "~/components/ui";
import { useWords } from "~/lib/i18n/useWords";
import { isFax, phoneLabelText, smsHref } from "~/lib/providers/contactActions";

type DataAttrs = { [attr: `data-${string}`]: string | undefined };

/** Whether a number among these can be texted: never a fax. */
export const canText = (phones: readonly ProviderPhone[]) =>
  phones.some((phone) => !isFax(phone) && !!smsHref(phone.number));

/**
 * Text someone: opens the phone's own messages app with `message` written
 * out, for them to send. A menu of their numbers (never a fax) when there are several;
 * nothing when there's none.
 */
export function TextButton({
  phones,
  message,
  children,
  ...data
}: {
  phones: readonly ProviderPhone[];
  message: string;
  children: ReactNode;
} & DataAttrs) {
  const words = useWords();
  const numbers = phones.flatMap((phone, i) => {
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
  const [first] = numbers;
  if (!first) return null;
  if (numbers.length === 1)
    return (
      <Button {...data} href={first.href} variant="outlined" icon={MessageSquare}>
        {children}
      </Button>
    );
  const items: MenuEntry[] = numbers.map(({ id, href, label }) => ({
    id,
    label,
    icon: MessageSquare,
    // Not the item's `href`: a menu's links are the router's.
    onAction: () => window.location.assign(href),
  }));
  return (
    <Menu {...data} items={items} variant="outlined" icon={MessageSquare} placement="bottom start" width="lg">
      {children}
    </Menu>
  );
}
