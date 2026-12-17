import type { FlagSpec } from "~/lib/app-shell/flags";

import { useSyncExternalStore } from "react";
import { settings } from "@caretook/data/i18n";
import { SettingsCard } from "~/components/settings";
import { Badge, Button, CheckField, EmptyState } from "~/components/ui";
import {
  clearFlagOverrides,
  FLAGS,
  flagOn,
  readOverrides,
  setFlagOverride,
  subscribeStore,
  useFlag,
} from "~/lib/app-shell/flags";
import { useText } from "~/lib/i18n/useText";

function FlagSwitch<R extends Record<string, FlagSpec>>({
  name,
  registry,
}: {
  name: keyof R & string;
  registry: R;
}) {
  const t = useText(settings);
  const on = useFlag<R>(name, registry);
  // The default is the resolver's answer with no override on this device.
  const defaultOn = flagOn(registry, name, import.meta.env.APP_ENV, {});
  const changed = on !== defaultOn;
  return (
    <CheckField
      label={name}
      // The changed mark sits in the help, so it describes the checkbox too.
      help={
        <>
          {registry[name]?.description}
          {changed && (
            <Badge className="ml-2" data-flag-changed={name}>
              {t("flags.changed")}
            </Badge>
          )}
        </>
      }
      checked={on}
      onChange={(event) => {
        const checked = event.currentTarget.checked;
        setFlagOverride<R>(name, checked === defaultOn ? undefined : checked);
      }}
    />
  );
}

/** Each flag's switch for this device, a mark on one set away from its default, and Reset. */
export function FlagSwitches<R extends Record<string, FlagSpec> = typeof FLAGS>({
  registry = FLAGS as unknown as R,
}: {
  registry?: R;
}) {
  const t = useText(settings);
  const names = (Object.keys(registry) as (keyof R & string)[]).sort();
  // Only overrides of this registry's flags count: a stale key marks no switch, so it shows no Reset.
  const anyOverride = useSyncExternalStore(
    subscribeStore,
    () => Object.keys(readOverrides()).some((name) => Object.hasOwn(registry, name)),
    () => false,
  );
  return (
    <SettingsCard>
      {names.length === 0 ? (
        <EmptyState>{t("flags.none")}</EmptyState>
      ) : (
        <div className="space-y-4">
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
