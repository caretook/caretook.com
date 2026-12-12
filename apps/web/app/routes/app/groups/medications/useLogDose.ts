import type { TodayDose } from "./todayDose";
import type { CreateResult } from "~/lib/core/api";

import { useRef } from "react";
import { useFetcher } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { loadDueDoses, toDueDoses } from "~/lib/medications/dueDoses.sync";
import { getSync } from "~/lib/sync";
import { todayDoseFields } from "./todayDose";

/** How many doses of an as-needed medication the device's rows have given today. */
async function givenToday(groupId: string, medicationId: string) {
  const now = new Date();
  const due = toDueDoses(await loadDueDoses(getSync(), groupId, now), now);
  return due.asNeeded.find((a) => a.medication.id === medicationId)?.count ?? 0;
}

/**
 * One as-needed Log's save: posts a dose to the Schedule tab's route (a local
 * write; the live queries show it at once). Each control has its own, so two
 * quick taps on different rows never cancel each other. One press, one dose,
 * as `usePassLog`: a press while another is out is dropped, and so is one
 * after the write is through but before the screen shows it (`shown`, the
 * day's count on the screen, is the last save's, and the device's rows have
 * more); one undone can be logged again. `loggedId` is the last save's dose,
 * for its Undo.
 */
export function useLogDose(groupId: string) {
  const fetcher = useFetcher<CreateResult>();
  const { saveOnce } = useSaveOnce(fetcher.state, fetcher.data);
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const loggedId = result?.ok ? result.id : null;
  /** The count the screen showed at the last save. */
  const savedAt = useRef<number | null>(null);
  const checking = useRef(false);

  const log = async (dose: TodayDose, shown: number) => {
    if (checking.current) return;
    if (loggedId && savedAt.current === shown) {
      checking.current = true;
      try {
        if ((await givenToday(groupId, dose.medicationId)) > shown) return;
      } finally {
        checking.current = false;
      }
    }
    saveOnce(() => {
      savedAt.current = shown;
      void fetcher.submit(todayDoseFields(dose), {
        method: "post",
        action: appUrls.medicationSchedule(groupId),
      });
    });
  };

  return {
    log,
    busy: fetcher.state !== "idle",
    /** The last save's dose id, once it's through (a new string per save). */
    loggedId,
    error: result && !result.ok ? result.error : null,
  };
}
