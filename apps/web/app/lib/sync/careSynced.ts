/** The sync priority of everything the screens need; the files' read text comes after it (`sync-config.yaml`). */
export const CARE_PRIORITY = 2;

/** The part of PowerSync's status that says what has come down. */
export type SyncedStatus = {
  hasSynced?: boolean;
  statusForPriority?: (priority: number) => { hasSynced?: boolean } | undefined;
};

/** Whether the first download of everything the screens need is done, whatever of the files' read text is still to come. */
export const careSynced = (status: SyncedStatus): boolean =>
  !!(status.statusForPriority ? status.statusForPriority(CARE_PRIORITY)?.hasSynced : status.hasSynced);
