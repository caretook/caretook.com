import type { LucideIcon } from "lucide-react";
import type { ContactAction } from "~/lib/providers/contactActions";

import { Globe, Mail, MapPin, MessageSquare, Navigation, Phone, Printer } from "lucide-react";
import { Button } from "~/components/ui";

// A provider's contact actions (`lib/providers/contactActions.ts`) as icon-button
// links: the directory's rows, a medication's or todo's providers, an entry's
// or period's place. The provider page has them beside each fact (`ProviderDetails`).

export const ACTION_ICONS: Record<ContactAction["kind"], LucideIcon> = {
  call: Phone,
  text: MessageSquare,
  email: Mail,
  map: MapPin,
  website: Globe,
};

/** The icon beside a fax number, which does nothing. */
export const FAX_ICON = Printer;

/** The icons on buttons: a map button gives directions (a written address keeps `ACTION_ICONS`' pin). */
export const BUTTON_ICONS: Record<ContactAction["kind"], LucideIcon> = {
  ...ACTION_ICONS,
  map: Navigation,
};

/** Maps and websites open outside the app; calls and email hand over to the phone. */
export const opensElsewhere = (action: ContactAction) => action.kind === "map" || action.kind === "website";

/** Link attributes for an action: a new tab (without an opener) for maps and websites. */
export const actionLinkProps = (action: ContactAction) =>
  opensElsewhere(action) ? { target: "_blank" as const, rel: "noopener noreferrer" } : {};

/** One-tap contact links: icon buttons named for what they do ("Call Dr. Alvarez, office"). */
export function ContactActions({ actions }: { actions: ContactAction[] }) {
  if (actions.length === 0) return null;
  return (
    <ul className="relative z-10 flex shrink-0 items-center gap-1" data-contact-actions>
      {actions.map((action) => (
        <li key={`${action.kind}:${action.href}`}>
          <Button
            href={action.href}
            variant="ghost"
            size="sm"
            icon={BUTTON_ICONS[action.kind]}
            label={action.label}
            data-action={action.kind}
            {...actionLinkProps(action)}
          />
        </li>
      ))}
    </ul>
  );
}
