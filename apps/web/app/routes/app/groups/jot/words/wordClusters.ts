import type { GuideWordGroup } from "@caretook/data/schema";

/** The guide's word groups by what they're for: the part of a group's id before its dash. */
const CLUSTER_TITLES: Record<string, string> = {
  prefix: "Starting a line",
  vital: "Vitals",
  unit: "Units",
  dose: "Doses",
  role: "What happened and what's next",
  page: "Going to a page",
};

type WordCluster = { id: string; title: string; groups: readonly GuideWordGroup[] };

/**
 * The groups under their headings, in the guide's order. A group whose id has
 * no cluster (symptoms, in a new tab) is one of its own, under its own title.
 */
export function wordClusters(groups: readonly GuideWordGroup[]): WordCluster[] {
  const clusters = new Map<string, GuideWordGroup[]>();
  for (const group of groups) {
    const prefix = group.id.split("-", 1)[0]!;
    const id = prefix in CLUSTER_TITLES ? prefix : group.id;
    clusters.set(id, [...(clusters.get(id) ?? []), group]);
  }
  return [...clusters].map(([id, own]) => ({ id, title: CLUSTER_TITLES[id] ?? own[0]!.title, groups: own }));
}
