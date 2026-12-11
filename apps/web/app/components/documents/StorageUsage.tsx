import { settings } from "@caretook/data/i18n";
import { ORPCError } from "@orpc/client";
import { useEffect, useState } from "react";
import { SettingsCard } from "~/components/settings";
import { formatStorage } from "~/lib/documents/storageUsage";
import { rpc } from "~/lib/core/rpc";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";
import { useOnline } from "~/lib/sync/useOnline";

type Amount = { bytes: number; limit: number };

/**
 * The server has no such group for this person: deleted, or they left it,
 * while the device still holds its copy and the page is open.
 */
const isGroupGone = (e: unknown) =>
  e instanceof ORPCError && (e.data as { code?: unknown } | undefined)?.code === "documentService:notFound";

/**
 * Documents' storage used: "<used> of <limit>" with a bar, for the care
 * group's total (`scope="group"`) or the bytes the person added across their
 * groups (`scope="person"`). Read from the server, so it shows only online,
 * and not at all when the call fails (logged, unless the group is gone). The
 * group card asks through its `groupId`; the person card needs no group
 * (`documents.myUsage`).
 */
export function StorageUsage(props: { scope: "group"; groupId: string } | { scope: "person" }) {
  const { scope } = props;
  const groupId = props.scope === "group" ? props.groupId : undefined;
  const t = useText(settings);
  const { locale } = useFormat();
  const online = useOnline();
  const [amount, setAmount] = useState<Amount>();

  useEffect(() => {
    if (!online) return;
    let current = true;
    (groupId === undefined
      ? rpc.documents.myUsage()
      : rpc.documents.usage({ groupId }).then((usage) => usage.group)
    )
      .then((next) => current && setAmount(next))
      .catch((e: unknown) => {
        if (!isGroupGone(e)) console.error("Couldn't load the storage used", e);
        if (current) setAmount(undefined);
      });
    return () => {
      current = false;
    };
  }, [online, groupId, scope]);

  if (!online || !amount) return null;
  return (
    <SettingsCard id={`${scope}-storage`} title={t(`storage.${scope}.title`)}>
      <div className="space-y-2">
        <p>{t(`storage.${scope}.about`)}</p>
        <p data-storage-used="">
          {t("storage.used", {
            used: formatStorage(amount.bytes, locale),
            limit: formatStorage(amount.limit, locale),
          })}
        </p>
        <progress
          className="progress progress-primary w-full"
          aria-label={t("storage.bar")}
          value={Math.min(amount.bytes, amount.limit)}
          max={amount.limit}
        />
      </div>
    </SettingsCard>
  );
}
