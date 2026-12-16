import type { ReactNode } from "react";
import type { ProviderRow } from "~/lib/providers/providers.sync";
import type { useSheetProviders } from "./useSheetProviders";
import type { useSheetRemovals } from "./useSheetRemovals";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { ProviderTypeIcon } from "~/components/providers";
import { ConfirmDialog, IconButton, ListRow, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { chipLabel } from "~/lib/providers/entryProvidersText";

type Removals = Omit<ReturnType<typeof useSheetRemovals>, "region">;
type SheetProvider = ReturnType<typeof useSheetProviders>[number];

/** A row's icon, name and the quiet line under it. */
export function RowText({
  icon,
  name,
  detail,
  muted,
}: {
  icon: ReactNode;
  name: string;
  detail: string;
  muted: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      {icon}
      <div className="min-w-0">
        <p className={`wrap-anywhere ${muted ? "text-faint" : ""}`.trim()}>{name}</p>
        <p className="text-muted text-sm">{detail}</p>
      </div>
    </div>
  );
}

/** A row's ×, which takes it off the entry. */
export function RemoveButton({ name, onPress }: { name: string; onPress: () => void }) {
  const t = useText(entryMembersText);
  return (
    <IconButton
      label={t("sheet.list.remove", { name })}
      icon={X}
      onPress={onPress}
      hitArea
      data-sheet-remove=""
    />
  );
}

/** The row key of a provider on the entry. */
export const providerKey = (provider: Pick<ProviderRow, "id">) => `provider:${provider.id}`;

/** A provider on the entry (linked, or a draft's): its type, name and ×; a deleted one greyed. */
export function ProviderSheetRow({ provider, removals }: { provider: SheetProvider; removals: Removals }) {
  const t = useText(entryMembersText);
  const words = useWords();
  const key = providerKey(provider);
  const name = chipLabel(provider, words);
  return (
    <ListRow
      data-sheet-row={key}
      trailing={<RemoveButton name={name} onPress={() => removals.removeProvider(key, name, provider)} />}
    >
      <RowText
        icon={
          <ProviderTypeIcon
            type={provider.type}
            removed={!!provider.deletedAt}
            primary={provider.isPrimary}
            className="size-7"
          />
        }
        name={name}
        detail={t("sheet.list.provider")}
        muted={!!provider.deletedAt}
      />
    </ListRow>
  );
}

/** Under a sheet's list: a refused removal or Undo, and the question a removal without Undo asks. */
export function RemovalNotes({ removals }: { removals: Removals }) {
  const t = useText(entryMembersText);
  const { confirming } = removals;
  return (
    <>
      {removals.error && <Message tone="error">{removals.error}</Message>}
      {confirming && (
        <ConfirmDialog
          open={removals.confirmOpen}
          title={t("sheet.list.confirmTitle", { name: confirming.name })}
          message={t("remove.confirmMessage")}
          confirmLabel={t("remove.confirm")}
          onConfirm={removals.confirm}
          onClose={removals.cancel}
        />
      )}
    </>
  );
}

/**
 * The search's place above a sheet's list: focus waits here with the list
 * closed once no row is left; a typed character or ArrowDown goes into the box
 * (the character too), which opens its list. A listener of its own: the place
 * is a group, not a control, so it takes no key handler as a prop.
 */
export function SearchPlace({ label, children }: { label: string; children: ReactNode }) {
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const at = place.current;
    if (!at) return;
    const toBox = (e: KeyboardEvent) => {
      if (e.target !== at || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "ArrowDown" || e.key.length === 1) at.querySelector("input")?.focus();
    };
    at.addEventListener("keydown", toBox);
    return () => at.removeEventListener("keydown", toBox);
  }, []);
  return (
    <div
      role="group"
      aria-label={label}
      tabIndex={-1}
      className="outline-none"
      data-people-search=""
      ref={place}
    >
      {children}
    </div>
  );
}
