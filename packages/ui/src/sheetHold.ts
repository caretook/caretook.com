// A write a sheet makes at once (a tick, a pick, a remove) with no busy button
// to show it. Its refusal shows in the sheet, so a swipe waits for the answer
// (`useSheetSwipe`). One count for every sheet: only the top one can be swiped.
let writes = 0;

/** Runs through `write`, holding a sheet's swipe until it is answered. */
export async function holdSheets<T>(write: Promise<T>): Promise<T> {
  writes++;
  try {
    return await write;
  } finally {
    writes--;
  }
}

export const isSheetHeld = () => writes > 0;
