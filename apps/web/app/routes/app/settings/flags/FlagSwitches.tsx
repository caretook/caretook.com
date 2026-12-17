import type { FlagSpec } from "~/lib/app-shell/flags";

import { useSyncExternalStore } from "react";
import { settings } from "@caretook/data/i18n";
import { SettingsCard } from "~/components/settings";
import { Badge, Button, CheckField, EmptyState } from "~/components/ui";
import {
  clearFlagOverrides,
  FLAGS,
  readOverrides,
  setFlagOverride,
  subscribeFlags,
  useFlag,
} from "~/lib/app-shell/flags";
import { useText } from "~/lib/i18n/useText";

/** Outside production a flag is on unless this device overrides it. */
const DEFAULT_ON = true;

function FlagSwitch<R extends Record<string, FlagSpec>>({
  name,
  registry,
}: {
  name: keyof R & string;
  registry: R;
}) {
  const t = useText(settings);
  const on = useFlag<R>(name, registry);
  return (
    <div className="space-y-1">
      <CheckField
        label={name}
        help={registry[name]?.description}
        checked={on}
        onChange={(event) =>
          setFlagOverride<R>(
            name,
            event.currentTarget.checked === DEFAULT_ON ? undefined : event.currentTarget.checked,
          )
        }
      />
      {on !== DEFAULT_ON && <Badge data-flag-changed={name}>{t("flags.changed")}</Badge>}
    </div>
  );
}

/** Each flag's switch for this device, a mark on one set away from its default, and Reset. */
export function FlagSwitches<R extends Record<string, FlagSpec> = typeof FLAGS>({
  registry = FLAGS as unknown as R,
}: {
  registry?: R;
}) {
  const t = useText(settings);
  const names = Object.keys(registry).sort() as (keyof R & string)[];
  // Reset shows while this device stores any override.
  const anyOverride = useSyncExternalStore(
    subscribeFlags,
    () => Object.keys(readOverrides()).length > 0,
    () => false,
  );
  return (
    <SettingsCard>
      {names.length === 0 ? (
        <EmptyState>{t("flags.none")}</EmptyState>
      ) : (
        <div className="space-y-3">
          <p className="text-muted text-sm">{t("flags.help")}</p>
          {names.map((name) => (
            <FlagSwitch key={name} name={name} registry={registry} />
          ))}
          {anyOverride && (
            <Button type="button" onClick={clearFlagOverrides}>
              {t("flags.reset")}
            </Button>
          )}
        </div>
      )}
    </SettingsCard>
  );
}
