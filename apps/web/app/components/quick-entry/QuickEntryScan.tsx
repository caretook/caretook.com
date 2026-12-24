import type { ScanKind, ScannedMedication } from "@caretook/data/domain";
import type { ListedMedications } from "~/components/medications/MedicationListReview";
import type { RecentAction } from "~/lib/app-shell/recentActions";
import type { ListedContacts } from "~/components/providers/ContactsReview";
import type { PassRow } from "~/lib/medications/passRows.sync";
import type { ProviderRow } from "~/lib/providers/providers.sync";
import type { ContactHere } from "~/lib/providers/scannedContacts";
import type { ScanFound, ScanMatch } from "~/lib/scan/scanFound";

import { common, scan } from "@caretook/data/i18n";
import { medicationTitle } from "@caretook/data/schema";
import { ScanText, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { listedMedications, MedicationListReview } from "~/components/medications/MedicationListReview";
import { useMedicationReaders } from "~/components/medications/useMedicationReaders";
import { ContactsReview, listedContacts } from "~/components/providers/ContactsReview";
import { ScanScreen } from "~/components/scan";
import { Badge, Button, ChipGroup, IconButton, IconChip, Message } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useFlag } from "~/lib/app-shell/flags";
import { useGroup } from "~/lib/app-shell/group";
import { closeQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { keepUnits } from "~/lib/core/keepUnits";
import { useText } from "~/lib/i18n/useText";
import { useDrugNamesLoading } from "~/lib/medications/drugNames";
import { MEDICATION_SHEET_STATE } from "~/lib/medications/medicationSheets";
import { passesQuery, toPasses } from "~/lib/medications/passRows.sync";
import { contactReader } from "~/lib/providers/contactReader";
import { providersQuery, toProviders } from "~/lib/providers/providers.sync";
import { handScan } from "~/lib/scan/scanHandover";
import { getSync, useLiveQuery } from "~/lib/sync";
import { readRows } from "~/lib/timeline/timeline.sync";

/** How long a removed card can be brought back, as the other Undos. */
const UNDO_MS = 20_000;

/** Until the device has answered. */
const NOT_YET: PassRow[] = [];

type Checking =
  | { kind: "medicationList"; listed: ListedMedications }
  | { kind: "contacts"; listed: ListedContacts; providers: ContactHere[] };

/**
 * Jot's scan: the scan's screen with every reader (a medicine's label, a medication list, a page of contacts),
 * then what it found as one card under the box, read the likeliest way, with the other readings and "Make it a
 * note" a tap away. A list or a page of contacts is checked in the shared review and saved there together, with
 * one Undo, shown by Jot in a line of its own and not as a toast (`onSaved`); a label opens the Add medication sheet filled in, where it is saved or not. Text that is
 * none of them goes straight to the box as a note's words (`onNote`). Nothing is saved here, and what was
 * scanned is held in this component only. A removed card leaves "Scan removed · Undo" in its place for about
 * 20 s, the scan held here until then; the line is this component's own (not a toast, which a modal sheet
 * keeps out of reach, nor `PassUndoStatus`, which undoes doses), in that line's look. Loaded only when the Scan
 * button is tapped.
 */
export default function QuickEntryScan({
  inline = false,
  startCamera = false,
  onFound,
  onNote,
  onSaved,
  onClose,
}: {
  /** In the sheet: the paste-or-upload step stands in full-screen Jot, under the box, and not as a modal. */
  inline?: boolean;
  /** It opens on the camera (a phone that scans). */
  startCamera?: boolean;
  /** It read something: it is a card from now on. */
  onFound: () => void;
  /** The scan's words, to keep as a note: the box takes them. */
  onNote: (words: string) => void;
  /** A list's medications or a page's contacts were added: the action, whose Undo Jot shows in a line of its own. */
  onSaved: (action: RecentAction) => void;
  /** Cancelled, removed or handed on: the scan is over. */
  onClose: () => void;
}) {
  const t = useText(scan);
  const group = useGroup();
  const navigate = useNavigate();
  // A proposed schedule names the group's med times: the readers wait for them.
  const query = passesQuery(group.id, { includeDeleted: true });
  const passRows = useLiveQuery<PassRow>(query.sql, query.params, NOT_YET);
  const passes = useMemo(() => toPasses(passRows), [passRows]);
  const readers = useMedicationReaders(passes);
  // A label is read here only where the label scan is on.
  const labelScan = useFlag("labelScan");
  const loading = useDrugNamesLoading();
  const [found, setFound] = useState<ScanFound<ScanKind> | null>(null);
  const [shown, setShown] = useState(0);
  const [checking, setChecking] = useState<Checking | null>(null);
  const [opening, setOpening] = useState(false);
  /** The device couldn't say what the group has, so the review didn't open. */
  const [failed, setFailed] = useState(false);
  const [removed, setRemoved] = useState(false);
  const headingId = useId();
  const c = useText(common);

  // A removed card's time is up: the scan goes, as at Cancel. The box draws again at every key, with a new
  // `onClose` each time, which must not start the time over.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  // The time waits while the person holds the line: one who moved to it would lose their place if it went.
  // The focus this component puts on Undo itself holds nothing, or the line would never go.
  const [held, setHeld] = useState(false);
  const placed = useRef(false);
  useEffect(() => {
    if (!removed || held) return;
    const timer = setTimeout(() => close.current(), UNDO_MS);
    return () => clearTimeout(timer);
  }, [removed, held]);
  // The X that was pressed is gone with the card: the focus goes to Undo, which says what it undoes, and on
  // Undo back to the card.
  const line = useRef<HTMLParagraphElement>(null);
  const cardBox = useRef<HTMLDivElement>(null);
  const was = useRef(false);
  useEffect(() => {
    if (removed) {
      placed.current = true;
      line.current?.querySelector("button")?.focus();
      placed.current = false;
    } else if (was.current) cardBox.current?.querySelector<HTMLElement>("[data-quick-scan-go]")?.focus();
    was.current = removed;
  }, [removed]);
  const removedId = useId();

  if (!found) {
    if (passRows === NOT_YET) return null;
    return (
      <ScanScreen
        readers={[...(labelScan ? [readers.label] : []), readers.list, contactReader]}
        takesWords
        words={{
          title: t("jot.title"),
          sheet: t("jot.sheet"),
          how: t("jot.how"),
          nothing: t("jot.nothing"),
          loading: t("medication.loading"),
        }}
        loading={loading}
        inline={inline}
        startCamera={startCamera}
        onDone={(next) => {
          if (!next.readings.length) return onNote(next.text);
          setFound(next);
          onFound();
        }}
        onCancel={onClose}
      />
    );
  }

  if (removed)
    return (
      <div role="status" aria-live="polite">
        <p
          ref={line}
          className="rounded-box bg-info/10 flex items-center justify-between gap-3 px-3 py-2 text-sm"
          data-quick-scan-removed=""
          onFocus={() => setHeld(!placed.current)}
          onBlur={() => setHeld(false)}
        >
          <span id={removedId}>{t("jot.removed")}</span>
          <Button
            variant="ghost"
            size="sm"
            aria-describedby={removedId}
            onClick={() => {
              setHeld(false);
              setRemoved(false);
            }}
          >
            {c("kit.undo")}
          </Button>
        </p>
      </div>
    );

  const reading = found.readings[shown] ?? found.readings[0]!;
  const draft = reading.rows === "one" ? (reading.draft as ScannedMedication) : null;
  const title =
    reading.rows === "many"
      ? t(reading.kind === "contacts" ? "jot.contacts" : "jot.medications", { count: reading.found.length })
      : draft?.name
        ? medicationTitle({ name: draft.name, strength: draft.strength })
        : (draft?.nameRead?.text ?? t("jot.label"));

  /** The page's rows go to their review, weighed against what the group has at this moment. */
  const check = async (match: ScanMatch<ScanKind> & { rows: "many" }) => {
    setOpening(true);
    setFailed(false);
    try {
      if (match.kind === "contacts") {
        const rows = await readRows<ProviderRow>(getSync(), providersQuery(group.id));
        setChecking({
          kind: "contacts",
          listed: listedContacts(match.found, found.pages),
          providers: toProviders(rows),
        });
      } else
        setChecking({
          kind: "medicationList",
          listed: await listedMedications(group.id, match.found, found.pages),
        });
    } catch (error) {
      // The device couldn't say what the group has: the card stays, says so, and can be tried again.
      console.error("Couldn't read what the group has for a scanned page", error);
      setFailed(true);
    } finally {
      setOpening(false);
    }
  };

  /** The label's reading goes to the Add medication sheet, in memory, and Jot closes: it is saved there or not. */
  const open = async (scanned: ScannedMedication) => {
    handScan(scanned);
    onClose();
    closeQuickEntry();
    await navigate(appUrls.newMedication(group.id, "list"), { state: MEDICATION_SHEET_STATE });
  };

  return (
    <>
      <div
        ref={cardBox}
        className="rounded-box bg-base-100 border-base-300 border p-3"
        data-quick-scan={reading.kind}
        role="group"
        aria-labelledby={headingId}
      >
        <div className="flex items-start gap-2">
          <IconChip icon={ScanText} />
          <div className="min-w-0 flex-1">
            <p id={headingId} className="text-sm">
              <Badge data-quick-kind="">{t(`jot.kind.${reading.kind}`)}</Badge>
            </p>
            <p className="font-medium break-words" data-quick-title="">
              {keepUnits(title)}
            </p>
            <p className="text-muted text-sm">{t(draft ? "jot.opens" : "jot.unsaved")}</p>
          </div>
          <IconButton label={t("jot.remove")} icon={X} onPress={() => setRemoved(true)} />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <ChipGroup
            label={t("jot.otherWays")}
            actions={[
              ...found.readings.flatMap((other, index) =>
                other === reading
                  ? []
                  : [{ id: other.kind, label: t(`jot.as.${other.kind}`), onPress: () => setShown(index) }],
              ),
              { id: "note", label: t("jot.note"), onPress: () => onNote(found.text) },
            ]}
          />
          <Button
            variant="primary"
            size="sm"
            className="ms-auto"
            busy={opening}
            data-quick-scan-go=""
            onClick={() => void (draft ? open(draft) : reading.rows === "many" && check(reading))}
          >
            {t(draft ? "jot.open" : "jot.check")}
          </Button>
        </div>
        {failed && <Message tone="error">{c("errors.generic")}</Message>}
      </div>
      {checking?.kind === "medicationList" && (
        <MedicationListReview
          listed={checking.listed}
          readers={readers}
          passes={passes}
          onSaved={() => undefined}
          onAdded={onSaved}
          onCancel={() => setChecking(null)}
        />
      )}
      {checking?.kind === "contacts" && (
        <ContactsReview
          listed={checking.listed}
          providers={checking.providers}
          onSaved={() => undefined}
          onAdded={onSaved}
          onCancel={() => setChecking(null)}
        />
      )}
    </>
  );
}
