import type { Words } from "@caretook/data/i18n";

import { formString } from "../../../../../lib/core/form";
import { connectPage, connections } from "@caretook/data/i18n";
import { isManagerRole, isOwnerRole } from "@caretook/data/permissions";
import { activeWords } from "~/lib/i18n/useWords";

// Group settings → Assistants' pure parts: who sees what,
// and the page's wording. The server stays the authority.

/** What a member with `role` gets on the page: the switch (owners) and the group's connections (owners and admins). */
export const assistantsAccess = (role: string | null) => ({
  toggle: isOwnerRole(role),
  manage: isManagerRole(role),
});

/** What assistants do here: while the group is read only, they don't add entries. */
export const assistantsExplained = (readOnly: boolean, words: Words = activeWords()) =>
  words.of(connections)(readOnly ? "assistants.explainedReadOnly" : "assistants.explained");

/** The status line for whoever can't change the switch. */
export const assistantsStatus = (enabled: boolean, canToggle: boolean, words: Words = activeWords()) =>
  words.of(connections)(
    enabled ? "assistants.status.on" : canToggle ? "assistants.status.offOwner" : "assistants.status.off",
  );

/** The confirm before turning the switch off: how many it disconnects, and that on again restores none. */
export const turnOffMessage = (connected: number, words: Words = activeWords()) => {
  const t = words.of(connections);
  return connected === 0
    ? t("assistants.turnOffMessage.none")
    : t("assistants.turnOffMessage.some", { count: connected });
};

/** A connection's scope as plain words (`connectPage.scope`); a scope this build doesn't know shows as it is. */
export const scopeLabel = (scope: string, words: Words = activeWords()) =>
  scope === "read" || scope === "readWrite" ? words.of(connectPage)(`scope.${scope}`) : scope;

/** A connection's line: the owner's read-only setting when that's why it can only read, else its scope. */
export const connectionScopeLabel = (
  c: { scope: string; readOnlyByOwner: boolean },
  words: Words = activeWords(),
) => (c.readOnlyByOwner ? words.of(connectPage)("scope.readOnlyByOwner") : scopeLabel(c.scope, words));

/** The form's posts: the switch, the read-only and files choices, or disconnecting one connection. */
export type AssistantsIntent =
  | { intent: "setEnabled"; enabled: boolean }
  | { intent: "setReadOnly"; readOnly: boolean }
  | { intent: "setFiles"; files: boolean }
  | { intent: "disconnect"; id: string };

export const assistantsIntent = (form: FormData): AssistantsIntent | null => {
  const intent = form.get("intent");
  if (intent === "setEnabled") {
    const enabled = form.get("enabled");
    if (enabled === "on" || enabled === "off") return { intent, enabled: enabled === "on" };
  }
  if (intent === "setReadOnly") {
    const readOnly = form.get("readOnly");
    if (readOnly === "on" || readOnly === "off") return { intent, readOnly: readOnly === "on" };
  }
  if (intent === "setFiles") {
    const files = form.get("files");
    if (files === "on" || files === "off") return { intent, files: files === "on" };
  }
  const id = formString(form, "id");
  if (intent === "disconnect" && id) return { intent, id };
  return null;
};
