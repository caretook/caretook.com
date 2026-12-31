import type { CreateResult } from "~/lib/core/api";
import type { TodayDose } from "~/lib/medications/todayDose";

import { useFetcher } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useHold } from "~/lib/core/useHold";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { todayDoseFields } from "~/lib/medications/todayDose";

/**
 * One as-needed Log's save: posts a dose to the Schedule tab's route (a local
 * write; the live queries show it at once). Each control has its own, so two
 * quick taps on different rows never cancel each other. One press, one dose,
 * as `usePassLog`: a press while another is out is dropped, and so is one
 * until `HOLD_MS` after the write (`useHold`), so the rest of a double click
 * logs nothing even once the screen counts the first; `anyway` (a confirmed
 * "Log anyway?") isn't held. `loggedId` is the last save's dose, for its Undo.
 */
export function useLogDose(groupId: string) {
  const fetcher = useFetcher<CreateResult>();
  const { saveOnce } = useSaveOnce(fetcher.state, fetcher.data);
  const { held, holdFor } = useHold(groupId, true);
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const loggedId = result?.ok ? result.id : null;

  const log = (dose: TodayDose, { anyway = false }: { anyway?: boolean } = {}) => {
    if (held && !anyway) return;
    saveOnce(
      () =>
        void holdFor(() =>
          fetcher.submit(todayDoseFields(dose), {
            method: "post",
            action: appUrls.medicationSchedule(groupId),
          }),
        ),
      { felt: true },
    );
  };

  return {
    log,
    busy: fetcher.state !== "idle",
    /** The last save's dose id, once it's through (a new string per save). */
    loggedId,
    error: result && !result.ok ? result.error : null,
  };
}
