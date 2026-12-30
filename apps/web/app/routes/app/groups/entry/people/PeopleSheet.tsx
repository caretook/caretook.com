import type { Someone } from "./peopleList";
import type { NeedsEntry } from "./useRolesNeeded";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useEntryPeople } from "~/components/members/people/useEntryPeople";
import { HelpPageLink } from "~/components/shell";
import { FormTabs, Sheet } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { personKey } from "./peopleList";
import { PeopleTab } from "./PeopleTab";
import { heldRoles } from "./roleChanges";
import { RolesNeeded } from "./RolesNeeded";
import { RoleStep } from "./RoleStep";
import { focusRow, hasRow } from "./sheetFocus";

type PeopleSheetProps = {
  /** A repeating event's visit has its series: Roles needed asks which visits. */
  entry: NeedsEntry;
  /** Saves a draft; resolves true once the entry is stored. */
  ensureStored: () => Promise<boolean>;
  /** It has the Roles needed tab (an event still to come); without it, there are no tabs. */
  needs?: boolean;
  /** The tab it opens on, when it has tabs (the Roles needed one for a page's Roles button). */
  tab?: "people" | "needs";
  onClose: () => void;
  /** An Undo pressed once the sheet is closed was refused: its message. */
  onUndoRefused?: (error: string) => void;
};

/** What the sheet shows, each under its own title: everyone, or one person's roles. */
type Step = { show: "list" } | { show: "roles"; who: Someone };
const LIST: Step = { show: "list" };

/**
 * The caretakers on a note or event, and their roles, in one sheet. Writers
 * only: it closes when the role that lets one write is lost, and the role back
 * doesn't open it again. Each change saves as it's made, and opening it on a
 * draft stores nothing.
 */
export function PeopleSheet({ isOpen, ...props }: PeopleSheetProps & { isOpen: boolean }) {
  const { canWrite } = useGroup();
  const { onClose } = props;
  const lost = isOpen && !canWrite;
  useEffect(() => {
    if (lost) onClose();
  }, [lost, onClose]);
  // Unmounted when closed, so it opens on the list again, with nothing asked.
  return isOpen && canWrite ? <OpenSheet {...props} /> : null;
}

function OpenSheet({ entry, ensureStored, needs = false, tab, onClose, onUndoRefused }: PeopleSheetProps) {
  const t = useText(entryMembersText);
  const people = useEntryPeople(entry, needs);
  const { members, roles } = people;
  const [step, setStep] = useState<Step>(LIST);
  const who = step.show === "roles" ? step.who : null;
  const member = who && "userId" in who ? members.find((m) => m.user_id === who.userId) : undefined;
  // They left the group meanwhile: they have an × alone.
  if (who && "userId" in who && !member) setStep(LIST);

  // Back on the list, focus goes to the row whose roles these were. Someone just
  // added has none until the write is read, so it waits on the search's place
  // (the box would open its list), unless the user moves it.
  const list = useRef<HTMLDivElement>(null);
  const key = who && personKey(who);
  const lastKey = useRef<string | null>(null);
  const awaited = useRef<string | null>(null);
  useLayoutEffect(() => {
    const from = lastKey.current;
    lastKey.current = key;
    const waitingFor = awaited.current;
    awaited.current = null;
    const within = list.current;
    if (key || !within) return;
    const place = within.querySelector<HTMLElement>("[data-people-search]");
    const to = from ?? (document.activeElement === place ? waitingFor : null);
    if (!to) return;
    if (hasRow(within, to)) return focusRow(within, to, "[data-person-role]");
    place?.focus();
    awaited.current = to;
  });

  const name =
    who &&
    ("userId" in who ? member?.name || t("person.unnamed") : "newPerson" in who ? who.newPerson : who.name);
  const title = () => {
    if (!who || !name) return t("people.title");
    return t(heldRoles(roles, who).size ? "sheet.roles.title" : "sheet.roles.addTitle", { name });
  };
  const everyone = (
    <PeopleTab
      entry={entry}
      people={people}
      onRoles={(someone) => setStep({ show: "roles", who: someone })}
      onUndoRefused={onUndoRefused}
    />
  );
  return (
    <Sheet
      // A role's name half typed; the rest saves as it's made.
      guardChanges="[data-new-role]"
      isOpen
      onOpenChange={(open) => !open && onClose()}
      title={title()}
    >
      {/* Kept under the step, so going back shows it as it was. */}
      <div ref={list} hidden={!!who}>
        {needs ? (
          <FormTabs
            label={t("people.title")}
            defaultTab={tab}
            tabs={[
              { id: "people", label: t("sections.assigned"), panel: everyone },
              {
                id: "needs",
                label: t("sheet.needs.title"),
                panel: (
                  <>
                    <RolesNeeded entry={entry} ensureStored={ensureStored} onUndoRefused={onUndoRefused} />
                    <HelpPageLink page="eventRoles" className="mt-3" />
                  </>
                ),
              },
            ]}
          />
        ) : (
          everyone
        )}
      </div>
      {/* Mounted once all is read: it presses its first roles as it mounts. */}
      {who && name && people.ready && (
        <RoleStep
          key={key}
          entry={entry}
          who={who}
          name={name}
          people={people}
          ensureStored={ensureStored}
          onDone={(saved) => {
            // Someone new is listed by the id they were saved with.
            if (saved) lastKey.current = personKey(saved);
            setStep(LIST);
          }}
          onUndoRefused={onUndoRefused}
        />
      )}
    </Sheet>
  );
}
