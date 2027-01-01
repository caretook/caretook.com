import type { ProviderPhone } from "@caretook/data/schema";
import type { ReactNode } from "react";
import type { ContactAction } from "~/lib/providers/contactActions";

import { providerParts } from "@caretook/data/i18n";
import { Fact } from "~/components/facts";
import { ContactActions, ROW_HIT_AREAS, ROW_HIT_ROOM } from "~/components/providers";
import { TEXT_CAP } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { phoneActions, phoneLabelText } from "~/lib/providers/contactActions";

/** A value with the ways to reach it at the row's end, each a full tap target. */
export function Reach({ actions, children }: { actions: ContactAction[]; children: ReactNode }) {
  return (
    <span className={`flex min-h-11 items-center gap-3 ${ROW_HIT_AREAS} ${ROW_HIT_ROOM}`}>
      <span className="min-w-0 flex-1 font-medium wrap-anywhere">
        <span className={`block ${TEXT_CAP}`}>{children}</span>
      </span>
      <ContactActions actions={actions} />
    </span>
  );
}

/** Someone's numbers, each with its label and what it does; `children` under them. None: no fact. */
export function PhoneFact({
  name,
  phones,
  children,
}: {
  name: string;
  phones: readonly ProviderPhone[];
  children?: ReactNode;
}) {
  const parts = useText(providerParts);
  const words = useWords();
  if (phones.length === 0) return null;
  return (
    <Fact label={parts("form.phone")} wide data-detail="phone">
      {phones.map((phone, i) => (
        <Reach key={`${i}:${phone.number}`} actions={phoneActions(name, phone, words)}>
          {phone.number}{" "}
          <span className="text-muted text-sm font-normal">{phoneLabelText(phone.label, words)}</span>
        </Reach>
      ))}
      {children}
    </Fact>
  );
}
