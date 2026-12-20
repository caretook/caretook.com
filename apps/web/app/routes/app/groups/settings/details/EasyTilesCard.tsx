import type { EasyTile, EasyTileMode, EasyTiles } from "@caretook/data/schema";
import type { ActionResult } from "~/lib/core/api";
import type { RecipientWords } from "~/lib/assistant/easyTiles";
import type { Words } from "@caretook/data/i18n";

import { groupSettings } from "@caretook/data/i18n";
import { useState } from "react";
import { useFetcher } from "react-router";
import { EASY_TILE_COUNT } from "@caretook/data/schema";
import { Detail, Details, SaveRow, SettingsCard } from "~/components/settings";
import { HelpPageLink } from "~/components/shell";
import { ChoiceGroup, Field } from "~/components/ui";
import { FIXED_TILES, recipientWords, TILE_CHOICES, tileKey, tileLabel } from "~/lib/assistant/easyTiles";
import { useEasySetup } from "~/lib/assistant/easyMode.sync";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";
import { tileFieldName } from "../groupSettings";

const MODES: readonly EasyTileMode[] = ["learned", "fixed", "custom"];

const labels = (tiles: readonly EasyTile[], words: RecipientWords, text: Words) =>
  tiles.map((tile) => tileLabel(tile, words, text)).join(", ");

/**
 * Group settings Details' "Easy mode tiles" card: how easy mode picks
 * its four tiles (learned from use, the default; the fixed set; or four
 * picked here). Read live from the device; saved online through the API by
 * owners and admins (`careGroup.update`'s `easyTiles`), read-only otherwise.
 */
export function EasyTilesCard({
  userId,
  groupId,
  displayName,
  editable,
}: {
  /** The user the page was loaded for, whom a save names. */
  userId: string;
  groupId: string;
  displayName: string;
  /** Online, with the role to change the group. */
  editable: boolean;
}) {
  const t = useText(groupSettings);
  const text = useWords();
  const { setting, pronouns } = useEasySetup(groupId);
  const words = recipientWords(displayName, pronouns);
  const mode = setting?.mode ?? "learned";
  return (
    <SettingsCard id="easy-tiles" title={t("details.easy.title")}>
      <p className="text-muted text-sm">{t("details.easy.about")}</p>
      <HelpPageLink page="easyMode" />
      {editable ? (
        // Keyed on the saved choice: a synced change resets the form.
        <EasyTilesForm key={JSON.stringify(setting)} userId={userId} setting={setting} words={words} />
      ) : (
        <Details>
          <Detail label={t("details.easy.tiles")} value={t(`details.easy.mode.${mode}`)} />
          {setting?.mode === "custom" && (
            <Detail label={t("details.easy.picked")} value={labels(setting.tiles, words, text)} />
          )}
          {setting?.mode === "fixed" && (
            <Detail label={t("details.easy.shown")} value={labels(FIXED_TILES, words, text)} />
          )}
        </Details>
      )}
    </SettingsCard>
  );
}

function EasyTilesForm({
  userId,
  setting,
  words,
}: {
  userId: string;
  setting: EasyTiles | null;
  words: RecipientWords;
}) {
  const t = useText(groupSettings);
  const text = useWords();
  const fetcher = useFetcher<ActionResult>();
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const options = MODES.map((value) => ({ value, label: t(`details.easy.mode.${value}`) }));
  const [mode, setMode] = useState<EasyTileMode>(setting?.mode ?? "learned");
  const picked = setting?.mode === "custom" ? setting.tiles : FIXED_TILES;
  return (
    <fetcher.Form method="post" noValidate className="space-y-3" data-easy-tiles-form="">
      <input type="hidden" name="intent" value="easyTiles" />
      <input type="hidden" name={FOR_USER_FIELD} value={userId} />
      <ChoiceGroup
        name="mode"
        label={t("details.easy.tiles")}
        options={options}
        value={mode}
        onChange={setMode}
      />
      <p className="text-muted text-sm">
        {mode === "fixed"
          ? t("details.easy.help.fixed", { tiles: labels(FIXED_TILES, words, text) })
          : t(`details.easy.help.${mode}`)}
      </p>
      {mode === "custom" && (
        <div className="grid gap-2 sm:grid-cols-2">
          {Array.from({ length: EASY_TILE_COUNT }, (_, index) => (
            <Field key={index} kind="select" label={t("details.easy.tile", { number: index + 1 })}>
              {(control) => (
                <select
                  {...control}
                  name={tileFieldName(index)}
                  defaultValue={tileKey(picked[index] ?? FIXED_TILES[index]!)}
                >
                  {TILE_CHOICES.map((tile) => (
                    <option key={tileKey(tile)} value={tileKey(tile)}>
                      {tileLabel(tile, words, text)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          ))}
        </div>
      )}
      <SaveRow busy={fetcher.state !== "idle"} result={result} />
    </fetcher.Form>
  );
}
