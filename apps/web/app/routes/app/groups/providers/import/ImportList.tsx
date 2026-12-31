import type { DirectoryKind } from "~/lib/providers/providerDirectory";
import type { LocalProvider, ProviderRow } from "~/lib/providers/providers.sync";
import type { ImportResult } from "~/lib/providers/providerImport";

import { common, importText, labelWords, providers, providerShell } from "@caretook/data/i18n";
import { providerType } from "@caretook/data/labels/providers";
import { useMemo, useState } from "react";
import { useFetcher } from "react-router";
import { ProviderTypeIcon } from "~/components/providers";
import {
  Badge,
  Button,
  CheckField,
  ChipGroup,
  EmptyState,
  Field,
  List,
  Message,
  STATUS_TONE,
} from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { importButtonLabel, importSummary, notesStayIn } from "~/lib/providers/importWording";
import { CONTACT_KINDS, directoryList } from "~/lib/providers/providerDirectory";
import { alreadyHereIds } from "~/lib/providers/providerImport";
import { placeNameMap, placeNames } from "~/lib/providers/providerPlaces";
import { providersQuery, toProviders } from "~/lib/providers/providers.sync";
import { useLiveQuery } from "~/lib/sync";
import { kindName, kindSearchWords } from "../DirectoryFilters";

type ImportActionResult = { ok: true; results: ImportResult[] } | { ok: false; error: string };

/** A source group as the import sheet's loader reads it. */
export type ImportGroup = { id: string; name: string; rows: ProviderRow[] };

/**
 * One source group's providers (live) with the directory's search and type
 * chips, a checkbox each (disabled when already here), the notes rule, and
 * "Import N", then a status with the counts. Ticks clear after an import;
 * the copies show "Already here" once they're written.
 */
export function ImportList({
  group,
  target,
  onDone,
}: {
  group: ImportGroup;
  /** This group's providers (live). */
  target: LocalProvider[];
  onDone: () => void;
}) {
  const t = useText(providers);
  const shared = useText(common);
  const shell = useText(providerShell);
  const importing = useText(importText);
  const words = useWords();
  const query = providersQuery(group.id, { includeDeleted: true });
  const rows = useLiveQuery<ProviderRow>(query.sql, query.params, group.rows);
  const live = useMemo(() => toProviders(rows).filter((p) => !p.deletedAt), [rows]);
  const names = useMemo(() => placeNameMap(live), [live]);
  const here = useMemo(() => alreadyHereIds(live, target), [live, target]);

  const kindWords = useMemo(() => kindSearchWords(t, words), [t, words]);

  const [text, setText] = useState("");
  const [type, setType] = useState<DirectoryKind | null>(null);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const list = useMemo(
    () => directoryList(live, { side: null, q: text, types: type ? [type] : [], tags: [] }, { kindWords }),
    [live, text, type, kindWords],
  );
  const shown = [...list.current, ...list.past];
  const ticked = [...chosen].filter((id) => !here.has(id));

  const importer = useFetcher<ImportActionResult>();
  const busy = importer.state !== "idle";
  const result = !busy ? importer.data : undefined;

  const toggle = (id: string, on: boolean) =>
    setChosen((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const submit = () => {
    const form = new FormData();
    form.set("from", group.id);
    for (const id of ticked) form.append("id", id);
    setChosen(new Set());
    void importer.submit(form, { method: "post" });
  };

  return (
    <>
      <p className="text-muted text-sm" data-notes-rule>
        {notesStayIn(group.name, words)}
      </p>

      <Field label={t("import.search", { group: group.name })} labelHidden kind="input">
        {(control) => (
          <input
            {...control}
            type="search"
            placeholder={t("import.searchHint")}
            autoComplete="off"
            value={text}
            onChange={(e) => setText(e.currentTarget.value)}
          />
        )}
      </Field>
      <ChipGroup
        label={t("import.types")}
        actions={[
          { id: "all", label: t("import.allTypes"), pressed: !type, onPress: () => setType(null) },
          ...CONTACT_KINDS.map((value) => ({
            id: value,
            label: kindName(value, t, words),
            pressed: type === value,
            onPress: () => setType(value),
          })),
        ]}
      />

      {live.length === 0 ? (
        <EmptyState>{t("import.empty", { group: group.name })}</EmptyState>
      ) : shown.length === 0 ? (
        <EmptyState>{t("import.noMatch", { text: text.trim() })}</EmptyState>
      ) : (
        <List label={t("import.list", { group: group.name })}>
          {shown.map((p) => {
            const isHere = here.has(p.id);
            const details = [
              labelWords({ providerType }, p.type, words),
              p.specialty,
              placeNames(p, names),
            ].filter(Boolean);
            return (
              <li key={p.id} data-import-row={p.id}>
                <CheckField
                  className="px-3 py-2"
                  checked={!isHere && chosen.has(p.id)}
                  disabled={isHere}
                  onChange={(e) => toggle(p.id, e.currentTarget.checked)}
                  label={
                    <span className="flex items-center gap-3">
                      <ProviderTypeIcon
                        type={p.type}
                        past={p.status === "past"}
                        primary={p.isPrimary}
                        decorative
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium" data-import-name>
                          {p.name}
                        </span>
                        <span className="text-muted block truncate text-sm">
                          {details.join(" · ")}
                          {p.status === "past" && ` · ${shell("past")}`}
                        </span>
                      </span>
                      {isHere && (
                        <Badge tone={STATUS_TONE.past} className="shrink-0">
                          {importing("alreadyHere")}
                        </Badge>
                      )}
                    </span>
                  }
                />
              </li>
            );
          })}
        </List>
      )}

      <Message data-import-status="">{result?.ok ? importSummary(result.results, words) : ""}</Message>
      {result && !result.ok && <Message tone="error">{result.error}</Message>}

      <div className="flex justify-end gap-2" data-import-picks>
        {/* What the sheet's guard watches: a tick stays here while a search hides its row. */}
        {ticked.map((id) => (
          <input key={id} type="hidden" name="picked" value={id} />
        ))}
        <Button data-form-cancel="" onClick={onDone}>
          {shared("actions.done")}
        </Button>
        <Button
          variant="primary"
          busy={busy}
          disabled={ticked.length === 0}
          onClick={submit}
          data-import-submit=""
        >
          {importButtonLabel(ticked.length, words)}
        </Button>
      </div>
    </>
  );
}
