import { expect, it } from "vitest";
import { SCAN_LABELS } from "./labels.fixture";
import { unmarkedChanges } from "./medicationMarked.fixture";

// Every place of every label: the full set's (docs/domain/scan.md). The everyday set reads one label a language.
it.each(SCAN_LABELS.map((label) => [label.id, label] as const))(
  "a strange row or a word cut short leaves no direction or strength of label %s changed unmarked",
  (_, label) => {
    expect(unmarkedChanges(label)).toEqual([]);
  },
);
