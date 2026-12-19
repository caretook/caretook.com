import type { WebsiteCounts } from "./usageData";

import { PAGE_SOURCE } from "@caretook/data/domain";
import { EmptyState } from "~/components/ui";
import { MARKETING_PAGES } from "~/routes/marketing/site/pages";
import { adminDay } from "../accountDisplay";
import { AdminCard } from "../AdminCard";
import { CountTable, number } from "./CountTable";

// The public website's counts on /admin/usage: views and arrivals, by day, by
// page and by the site that sent the visit. A period with no views says so.

const LANGUAGE_IN_ENGLISH = new Intl.DisplayNames(["en"], { type: "language" });

/** A page and its language ("About, Spanish"); an id no longer on the site shows as it is. */
const pageName = (id: string, language: string) =>
  `${MARKETING_PAGES.find((p) => p.id === id)?.label ?? id}, ${LANGUAGE_IN_ENGLISH.of(language) ?? language}`;

/** The source words in English; a host name shows as it is, never as a link. */
const SOURCE_LABELS = new Map<string, string>([
  [PAGE_SOURCE.unknown, "Unknown"],
  [PAGE_SOURCE.other, "Other sites"],
]);

export function WebsiteReport({ days, website }: { days: number; website: WebsiteCounts }) {
  return (
    <>
      <AdminCard id="usage-website" title="Website">
        <dl className="flex flex-wrap gap-x-8 gap-y-2">
          <div data-website="views">
            <dt className="text-muted text-sm">Views</dt>
            <dd className="text-2xl font-semibold">{number(website.views)}</dd>
          </div>
          <div data-website="arrivals">
            <dt className="text-muted text-sm">Arrivals</dt>
            <dd className="text-2xl font-semibold">{number(website.arrivals)}</dd>
          </div>
        </dl>
        {website.views === 0 && <EmptyState>No website visits in the last {days} days.</EmptyState>}
      </AdminCard>
      {website.views > 0 && (
        <>
          <AdminCard id="usage-website-days" title="Website by day">
            <CountTable
              id="usage-website-days"
              columns={["Day", "Views", "Arrivals"]}
              rows={website.byDay.map((d) => ({
                key: d.day,
                label: adminDay(d.day),
                counts: [d.views, d.arrivals],
              }))}
            />
          </AdminCard>
          <AdminCard id="usage-website-pages" title="Website pages">
            <CountTable
              id="usage-website-pages"
              columns={["Page", "Views"]}
              rows={website.pages.map((p) => ({
                key: `${p.page}:${p.language}`,
                label: pageName(p.page, p.language),
                counts: [p.views],
              }))}
            />
          </AdminCard>
          <AdminCard id="usage-website-sources" title="Where visits came from">
            <CountTable
              id="usage-website-sources"
              columns={["Site", "Arrivals"]}
              rows={website.sources.map((s) => ({
                key: s.source,
                label: SOURCE_LABELS.get(s.source) ?? s.source,
                counts: [s.arrivals],
              }))}
            />
          </AdminCard>
        </>
      )}
    </>
  );
}
