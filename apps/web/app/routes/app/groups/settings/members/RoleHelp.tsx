import { common, members } from "@caretook/data/i18n";
import { GROUP_ROLES } from "@caretook/data/permissions";
import { useId, useRef, useState } from "react";
import { HelpPageLink } from "~/components/shell";
import { Button, LINK, TITLE_SUB, useShowModal } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { roleAbout, roleChanging, roleGroupName, roleName, roleSeeing } from "./roleText";

/** The picker's groups, in order. */
const ROLE_GROUPS = ["regular", "easier"] as const;

/**
 * "What can each role do?": a link beside a role picker's label that opens
 * a native modal <dialog> listing every role (`GROUP_ROLES`), grouped as the
 * picker groups them, with what each can see and change. It lists them all
 * for understanding; the picker still offers only the roles you may give.
 * Inside a sheet it stacks above it (the top layer); Escape closes only the
 * dialog, and closing puts focus back on the link (the browser does).
 */
export function RoleHelp({ className = "" }: { className?: string }) {
  const t = useText(members);
  const tc = useText(common);
  const words = useWords();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useShowModal(ref, open);

  return (
    <>
      <button
        type="button"
        className={`${LINK} text-sm ${className}`}
        aria-haspopup="dialog"
        data-role-help=""
        onClick={() => setOpen(true)}
      >
        {t("roleHelp.link")}
      </button>
      <dialog
        ref={ref}
        className="modal"
        aria-labelledby={titleId}
        data-role-guide=""
        onClose={() => setOpen(false)}
        onKeyDown={(e) => e.key === "Escape" && e.stopPropagation()}
      >
        <div className="modal-box">
          <h2 id={titleId} className="text-lg font-semibold">
            {t("roleHelp.link")}
          </h2>
          {ROLE_GROUPS.map((group) => (
            <section key={group} className="mt-4" data-role-guide-group={group}>
              <h3 className={TITLE_SUB}>{roleGroupName(group, words)}</h3>
              <dl className="mt-2 space-y-3">
                {GROUP_ROLES.filter((role) => role.group === group).map((role) => (
                  <div key={role.name} data-role-guide-role={role.name}>
                    <dt className="font-semibold">{roleName(role.name, words)}</dt>
                    <dd className="space-y-1 text-sm">
                      <p>{roleAbout(role.name, words)}</p>
                      <p>
                        <span className="font-medium">{t("roleHelp.sees")}</span>
                        {roleSeeing(role.name, words)}
                      </p>
                      <p>
                        <span className="font-medium">{t("roleHelp.changes")}</span>
                        {roleChanging(role.name, words)}
                      </p>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
          <HelpPageLink page="invite" className="mt-4" onPress={() => ref.current?.close()} />
          <div className="modal-action">
            {/* Closing the <dialog> runs onClose, as Escape does. */}
            <Button onClick={() => ref.current?.close()}>{tc("actions.done")}</Button>
          </div>
        </div>
      </dialog>
    </>
  );
}
