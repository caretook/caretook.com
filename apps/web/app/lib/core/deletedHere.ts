// The records deleted on this device whose own pages may still stand behind their list, so Back to one goes on to
// the list rather than to "Not found" (a contact's: loadProvider). In the tab's storage as well as in memory, for a reload, or
// the phone closing the app's page, keeps the history. Ids only, and forgotten at sign-out (`forgetUserData`).

const KEY = "caretook:deletedHere";

const inMemory = new Set<string>();

/** A storage step that failed, by the error's name alone: a message can quote what is stored. */
const warn = (what: string, error: unknown) =>
  console.warn(`Records deleted here: ${what}`, error instanceof Error ? error.name : "");

const stored = (): string[] => {
  try {
    const ids: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? "[]");
    return Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : [];
  } catch (error) {
    warn("storage couldn't be read, so only memory has them", error);
    return [];
  }
};

/** Whether this device deleted the record since the tab was opened. */
export const isDeletedHere = (id: string) => inMemory.has(id) || stored().includes(id);

export const keepDeletedHere = (id: string) => {
  inMemory.add(id);
  try {
    sessionStorage.setItem(KEY, JSON.stringify([...new Set([...stored(), id])]));
  } catch (error) {
    // Memory has it; a reload won't.
    warn("storage refused the change", error);
  }
};

/** Forget them all, at sign-out. */
export const forgetDeletedHere = () => {
  inMemory.clear();
  try {
    sessionStorage.removeItem(KEY);
  } catch (error) {
    // It may still hold them, until the tab closes.
    warn("storage couldn't be cleared", error);
  }
};
