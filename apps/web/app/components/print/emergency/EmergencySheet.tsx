import type { EmergencySection, EmergencySheet as Sheet, SheetPhone } from "./emergencyPrintSheet";
import type { CSSProperties, ReactNode } from "react";
import type { LoadItem } from "~/lib/booklet/typeStep";

import { emergencySheet } from "@caretook/data/i18n";
import { sheetColumns, sheetType } from "~/components/print/sheetType";
import { COLUMN_GAP_MM, itemOf, lineOf, scaleOf, SHEET_MM, typeStep } from "~/lib/booklet/typeStep";
import { useText } from "~/lib/i18n/useText";

// The emergency sheet itself: whose it is and when it was printed, then each
// section with something in it, two to a row where they're short (the
// contacts and medications span the row). Compact type, so the seeded profile
// fits one printed page; long words wrap instead of widening the page. The
// print CSS in app.css makes it black on white.

/** Sections that take the whole row. */
const WIDE = new Set<EmergencySection["id"]>(["emergency", "medications"]);

const Muted = ({ children }: { children: ReactNode }) => (
  <span className="text-base-content/70">{children}</span>
);

function Phone({ phone }: { phone: SheetPhone }) {
  return (
    <span className="whitespace-nowrap" data-sheet-phone="">
      {phone.number}
      {phone.label && <Muted> ({phone.label})</Muted>}
    </span>
  );
}

const Phones = ({ phones }: { phones: SheetPhone[] }) =>
  phones.length ? (
    <span className="flex flex-wrap gap-x-3">
      {phones.map((p, i) => (
        <Phone key={i} phone={p} />
      ))}
    </span>
  ) : null;

function SectionBody({ section, wide = false }: { section: EmergencySection; wide?: boolean }) {
  const t = useText(emergencySheet);
  switch (section.id) {
    case "basics":
      return (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
          {section.lines.map((line) => (
            <div key={line.id} className="contents" data-sheet-basic={line.id}>
              <dt className="text-base-content/70">{line.label}</dt>
              <dd className="font-semibold">
                {line.spoken ? (
                  <>
                    <span aria-hidden="true">{line.value}</span>
                    <span className="sr-only">{line.spoken}</span>
                  </>
                ) : (
                  line.value
                )}
              </dd>
            </div>
          ))}
        </dl>
      );
    case "note":
      return <p className="whitespace-pre-line">{section.text}</p>;
    case "contact":
      return (
        <div className="space-y-0.5">
          {section.address && <p className="whitespace-pre-line">{section.address}</p>}
          <Phones phones={section.phones} />
        </div>
      );
    case "insurance":
      return (
        <ul className="space-y-1">
          {section.plans.map((plan) => (
            <li key={plan.id} data-sheet-plan={plan.id}>
              <span className="font-semibold">{plan.title}</span> <Muted>({plan.rank})</Muted>
              <span className="block">
                {t("insurance.memberId", { id: plan.memberId })}
                {plan.groupNumber && ` · ${t("insurance.group", { number: plan.groupNumber })}`}
                {plan.phone && (
                  <>
                    {" · "}
                    <span className="whitespace-nowrap">{plan.phone}</span>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      );
    case "emergency":
      return (
        <ol className={`grid gap-x-6 gap-y-1 ${wide ? "" : "sm:grid-cols-2 print:grid-cols-2"}`}>
          {section.contacts.map((c) => (
            <li
              key={c.key}
              className="flex gap-2"
              data-sheet-contact={c.key}
              data-primary={c.isPrimary ? "" : undefined}
            >
              <span className="w-4 shrink-0 text-right tabular-nums print:w-auto">{c.position}.</span>
              <span className="min-w-0">
                <span className="font-semibold" data-sheet-name="">
                  {c.name}
                </span>
                {c.relationship && <Muted> · {c.relationship}</Muted>}
                {c.isPrimary && (
                  <span
                    className="ml-1.5 inline-block rounded border px-1 text-xs font-semibold whitespace-nowrap"
                    data-sheet-badge="primary"
                  >
                    {t("emergency.primary")}
                  </span>
                )}
                <Phones phones={c.phones} />
              </span>
            </li>
          ))}
        </ol>
      );
    case "medications":
      return (
        <ul
          className={`grid gap-x-6 gap-y-1 sm:grid-cols-2 ${wide ? `print:block ${sheetColumns.three}` : "print:grid-cols-2"}`}
        >
          {section.medications.map((m) => (
            <li
              key={m.id}
              className={wide ? "break-inside-avoid print:pb-[1mm]" : undefined}
              data-sheet-medication={m.id}
            >
              <span className="font-semibold" data-sheet-name="">
                {m.title}
              </span>
              <span className="block">{m.howTaken}</span>
              {m.directions && (
                <span className="block">
                  <Muted>{m.directions}</Muted>
                </span>
              )}
            </li>
          ))}
        </ul>
      );
    case "allergies":
      return section.empty ? (
        <p className="font-semibold" data-sheet-allergies-empty="">
          {section.empty}
        </p>
      ) : (
        <ul className={`space-y-0.5 ${wide ? "list-disc ps-5 print:space-y-0 print:ps-[1.3em]" : ""}`}>
          {section.allergies.map((a) => (
            <li key={a.id} className={a.severe ? "font-semibold" : undefined} data-sheet-allergy="">
              {a.text}
            </li>
          ))}
        </ul>
      );
    case "conditions":
      return section.empty ? (
        <p className="font-semibold" data-sheet-conditions-empty="">
          {section.empty}
        </p>
      ) : (
        <ul className={`space-y-0.5 ${wide ? "list-disc ps-5 print:space-y-0 print:ps-[1.3em]" : ""}`}>
          {section.conditions.map((c) => (
            <li key={c.id} data-sheet-condition="">
              {c.text}
            </li>
          ))}
        </ul>
      );
    case "careTeam":
      return (
        <ul className="space-y-1">
          {section.providers.map((p) => (
            <li key={p.id} data-sheet-provider={p.id}>
              <span className="font-semibold" data-sheet-name="">
                {p.name}
              </span>
              <Muted> · {p.role}</Muted>
              {p.phone && (
                <span className="block">
                  <Phone phone={p.phone} />
                </span>
              )}
            </li>
          ))}
        </ul>
      );
  }
}

const CAPS = "font-semibold tracking-wide uppercase";

function SheetSection({
  section,
  className,
  heading,
  wide = false,
}: {
  section: EmergencySection;
  className: string;
  heading: string;
  wide?: boolean;
}) {
  return (
    <section
      aria-labelledby={`sheet-${section.id}`}
      className={`min-w-0 break-inside-avoid ${className}`}
      data-sheet-section={section.id}
    >
      <h2 id={`sheet-${section.id}`} className={`border-base-300 border-b text-sm ${CAPS} ${heading}`}>
        {section.title}
      </h2>
      <SectionBody section={section} wide={wide} />
    </section>
  );
}

/** The sections in the landscape sheet's three columns, in their order down each; the medications go across the foot. */
const WIDE_COLUMNS: readonly (readonly EmergencySection["id"][])[] = [
  ["basics", "allergies", "conditions"],
  ["emergency", "contact", "insurance"],
  ["note", "careTeam"],
];

const WIDE_COLUMN_MM = (SHEET_MM.width - 2 * COLUMN_GAP_MM) / 3;

/** A section's lines, for the landscape sheet's type. */
const sectionLoad = (section: EmergencySection): LoadItem[] => {
  const phones = (all: readonly SheetPhone[]) =>
    all.length > 0 && lineOf(all.map((p) => `${p.number} (${p.label ?? ""})`).join("   "));
  const heading: LoadItem = { lines: [lineOf(section.title.toUpperCase(), 9.5)], gap: 4.5, heading: true };
  const plain = (texts: readonly string[]) => texts.map((text) => itemOf([lineOf(`-- ${text}`)], 0));
  const items = (): LoadItem[] => {
    switch (section.id) {
      case "basics":
        return section.lines.map((line) => itemOf([lineOf(`${line.label}        ${line.value}`)], 0.5));
      case "note":
        return [itemOf([lineOf(section.text)], 0)];
      case "contact":
        return [itemOf([section.address && lineOf(section.address), phones(section.phones)], 0)];
      case "insurance":
        return section.plans.map((plan) =>
          itemOf(
            [
              lineOf(`${plan.title} (${plan.rank})`),
              lineOf(
                [`Member ID ${plan.memberId}`, plan.groupNumber, plan.phone]
                  .filter(Boolean)
                  .join(" · Group "),
              ),
            ],
            1,
          ),
        );
      case "emergency":
        return section.contacts.map((c) =>
          itemOf(
            [
              lineOf(`1. ${c.name} · ${c.relationship ?? ""} ${c.isPrimary ? "Primary contact" : ""}`),
              phones(c.phones),
            ],
            1,
          ),
        );
      case "medications":
        return section.medications.map((m) =>
          itemOf([lineOf(m.title), lineOf(m.howTaken), m.directions && lineOf(m.directions)], 1),
        );
      case "allergies":
        return plain(section.allergies.map((a) => a.text));
      case "conditions":
        return plain(section.conditions.map((c) => c.text));
      case "careTeam":
        return section.providers.map((p) =>
          itemOf([lineOf(`${p.name} · ${p.role}`), p.phone && phones([p.phone])], 1),
        );
    }
  };
  return [heading, ...items(), itemOf([], 3)];
};

/** The sheet on a landscape page of the booklet: three columns, the medications in three more under them. */
function WideSheet({ sheet }: { sheet: Sheet }) {
  const t = useText(emergencySheet);
  const columns = WIDE_COLUMNS.map((ids) =>
    ids.flatMap((id) => sheet.sections.filter((section) => section.id === id)),
  );
  const medications = sheet.sections.find((section) => section.id === "medications");
  const step = typeStep(
    [
      columns.map((sections) => ({ width: WIDE_COLUMN_MM, items: sections.flatMap(sectionLoad) })),
      medications ? [{ width: SHEET_MM.width, columns: 3, items: sectionLoad(medications).slice(1) }] : [],
      medications ? [{ width: SHEET_MM.width, items: [itemOf([lineOf("-", 9.5)], 5)] }] : [],
    ],
    { head: (at) => 10.5 * scaleOf(at) + 8 },
  );
  const heading =
    "print:mb-[1mm] print:border-base-content/55 print:pb-[0.6mm] print:break-after-avoid print:text-[length:calc(var(--type,1)*9.5pt)] print:leading-[1.2]";
  return (
    <div
      className={`space-y-4 print:space-y-[3mm] ${sheetType.body}`}
      style={{ "--type": scaleOf(step) } as CSSProperties}
      data-type-step={step}
    >
      <header className="border-base-300 print:border-base-content/70 border-b-2 pb-2 print:flex print:items-end print:justify-between print:pb-[1.2mm]">
        <div>
          <h1 id="sheet-title" className={`text-base ${CAPS} ${sheetType.small}`}>
            {t("header.title")}
          </h1>
          <p className={`text-xl font-semibold ${sheetType.title}`} data-sheet-field="name">
            {sheet.recipient.name || t("header.notRecorded")}
          </p>
        </div>
        <SheetFacts
          wide
          sheet={sheet}
          className={`flex flex-wrap gap-x-4 print:block print:text-end ${sheetType.small}`}
        />
      </header>
      {sheet.sections.length === 0 ? (
        <p className="text-base-content/70">{t("header.empty")}</p>
      ) : (
        <>
          <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2 print:grid-cols-3 print:gap-x-[8mm]">
            {columns.map((sections, i) => (
              <div key={i} className="min-w-0 space-y-3 print:space-y-[3mm]">
                {sections.map((section) => (
                  <SheetSection
                    key={section.id}
                    section={section}
                    className="space-y-1 print:space-y-0"
                    heading={heading}
                    wide
                  />
                ))}
              </div>
            ))}
          </div>
          {medications && (
            <section aria-labelledby="sheet-medications" data-sheet-section="medications">
              <h2 id="sheet-medications" className={`border-base-300 border-b text-sm ${CAPS} ${heading}`}>
                {medications.title}
              </h2>
              <SectionBody section={medications} wide />
            </section>
          )}
        </>
      )}
    </div>
  );
}

/** When they were born, and the day the sheet was printed. */
function SheetFacts({ sheet, className, wide = false }: { sheet: Sheet; className: string; wide?: boolean }) {
  const t = useText(emergencySheet);
  return (
    <p className={className}>
      {(sheet.recipient.born || sheet.recipient.age) && (
        <span className={wide ? "print:block" : undefined} data-sheet-field="born">
          {[sheet.recipient.born && t("header.born", { date: sheet.recipient.born }), sheet.recipient.age]
            .filter(Boolean)
            .join(" · ")}
        </span>
      )}
      <span data-sheet-field="printed">{t("header.printed", { date: sheet.printedOn })}</span>
    </p>
  );
}

/** `wide`: on the booklet's landscape sheet, not its own upright one. */
export function EmergencySheet({ sheet, wide = false }: { sheet: Sheet; wide?: boolean }) {
  const t = useText(emergencySheet);
  if (wide)
    return (
      <article
        className="rounded-box border-base-300 bg-base-100 border p-4 text-sm wrap-break-word sm:p-6 print:rounded-none print:border-0 print:p-0"
        aria-labelledby="sheet-title"
        data-emergency-sheet=""
      >
        <WideSheet sheet={sheet} />
      </article>
    );
  return (
    <article
      className="rounded-box border-base-300 bg-base-100 space-y-4 border p-4 text-sm wrap-break-word sm:p-6 print:space-y-3 print:rounded-none print:border-0 print:p-0 print:text-[10.5pt] print:leading-snug"
      aria-labelledby="sheet-title"
      data-emergency-sheet=""
    >
      <header className="border-base-300 space-y-0.5 border-b-2 pb-2">
        <h1 id="sheet-title" className="text-base font-semibold tracking-wide uppercase">
          {t("header.title")}
        </h1>
        <p className="text-xl font-semibold" data-sheet-field="name">
          {sheet.recipient.name || t("header.notRecorded")}
        </p>
        <SheetFacts sheet={sheet} className="flex flex-wrap gap-x-4" />
      </header>

      {sheet.sections.length === 0 ? (
        <p className="text-base-content/70">{t("header.empty")}</p>
      ) : (
        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2 print:grid-cols-2">
          {sheet.sections.map((section) => (
            <SheetSection
              key={section.id}
              section={section}
              className={`space-y-1 ${WIDE.has(section.id) ? "sm:col-span-2 print:col-span-2" : ""}`}
              heading=""
            />
          ))}
        </div>
      )}
    </article>
  );
}
