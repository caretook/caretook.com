import type { DevicesActionResult } from "./route";
import type { DeviceRow } from "./devices";

import { settings } from "@caretook/data/i18n";
import { LogOut, Monitor, Smartphone } from "lucide-react";
import { useState } from "react";
import { useFetcher } from "react-router";
import { Badge, Button, ConfirmDialog, EmptyState, List, ListRow, Message } from "~/components/ui";
import { deviceInfo, deviceLabel } from "~/lib/auth/deviceLabel";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";

const MOBILE = new Set(["iPhone", "iPad", "Android"]);

/** What the confirm is about: one device, or every other one. */
type Pending = { kind: "one"; device: DeviceRow } | { kind: "others" } | null;

/** The account's sessions, this device first; Sign out on each other one, then Sign out everywhere else. */
export function DeviceList({ userId, devices }: { userId: string; devices: DeviceRow[] }) {
  const t = useText(settings);
  const format = useFormat();
  const name = (device: DeviceRow) =>
    deviceLabel(device.userAgent, {
      unknown: t("devices.name.unknown"),
      unknownBrowser: t("devices.name.unknownBrowser"),
      browserOn: (browser, os) => t("devices.name.browserOn", { browser, os }),
    });
  const fetcher = useFetcher<DevicesActionResult>();
  const [pending, setPending] = useState<Pending>(null);
  // What the last sign-out was, said once it has gone through.
  const [asked, setAsked] = useState<string | null>(null);
  const busy = fetcher.state !== "idle";
  const others = devices.filter((d) => !d.current);

  const confirm = () => {
    if (!pending) return;
    if (pending.kind === "one") {
      setAsked(t("devices.signedOut", { device: name(pending.device) }));
      void fetcher.submit({ intent: "signOut", userId, id: pending.device.id }, { method: "post" });
    } else {
      setAsked(t("devices.signedOutOthers"));
      void fetcher.submit({ intent: "signOutOthers", userId }, { method: "post" });
    }
    setPending(null);
  };

  return (
    <>
      <List data-devices="">
        {devices.map((d) => {
          const label = name(d);
          const Icon = MOBILE.has(deviceInfo(d.userAgent).os ?? "") ? Smartphone : Monitor;
          return (
            <ListRow
              key={d.id}
              data-device={d.id}
              data-current={d.current ? "" : undefined}
              trailing={
                !d.current && (
                  <Button
                    size="sm"
                    disabled={busy}
                    aria-label={t("devices.signOutOf", { device: label, when: format.ago(d.lastActive) })}
                    onClick={() => setPending({ kind: "one", device: d })}
                  >
                    {t("devices.signOut")}
                  </Button>
                )
              }
            >
              <div className="flex items-center gap-3">
                <Icon aria-hidden="true" className="text-muted size-5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium" data-device-label="">
                    {label}
                  </p>
                  <p className="text-muted text-sm">
                    {d.current ? (
                      <Badge tone="primary">{t("devices.current")}</Badge>
                    ) : (
                      t("devices.lastActive", { when: format.ago(d.lastActive) })
                    )}
                  </p>
                </div>
              </div>
            </ListRow>
          );
        })}
      </List>
      {others.length > 0 ? (
        <div className="pt-2">
          <Button
            variant="outlined"
            icon={LogOut}
            data-sign-out-others=""
            disabled={busy}
            onClick={() => setPending({ kind: "others" })}
          >
            {t("devices.signOutOthers")}
          </Button>
        </div>
      ) : (
        <EmptyState>{t("devices.none")}</EmptyState>
      )}
      <Message>{busy ? t("devices.signingOut") : fetcher.data?.ok ? (asked ?? "") : ""}</Message>
      {fetcher.state === "idle" && fetcher.data && !fetcher.data.ok && (
        <Message tone="error">{fetcher.data.error}</Message>
      )}
      <ConfirmDialog
        open={!!pending}
        title={
          pending?.kind === "one"
            ? t("devices.signOutTitle", { device: name(pending.device) })
            : t("devices.signOutOthersTitle")
        }
        message={
          pending?.kind === "one"
            ? t("devices.signOutMessage")
            : t("devices.signOutOthersMessage", { count: others.length })
        }
        confirmLabel={t("devices.signOut")}
        onConfirm={confirm}
        onClose={() => setPending(null)}
      />
    </>
  );
}
