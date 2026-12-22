// Whether another page of the app keeps the notes' file locked while this one
// starts: a page that the phone put to sleep in the middle of a transaction
// does, until it wakes or closes, and opening the file waits behind it without
// a word. This only looks and takes nothing: a page robbed of this lock would
// write on when it wakes, and could damage the notes.

/**
 * The lock PowerSync's worker takes for each use of the file (web 2.7:
 * `MultiDatabaseServer`), the file's name following. The first-sync browser
 * check reads this name and meets the real lock: it fails on a rename.
 */
const LOCK_PREFIX = "db-lock-";

const LOOK_EVERY_MS = 2_000;
/** How long one page may have the file, with another waiting, before it counts as locked. */
export const LOCKED_AFTER_MS = 10_000;

type Options = {
  /** Missing in a browser without Web Locks, or on an insecure origin. */
  locks: Pick<LockManager, "query"> | undefined;
  /** The database file's name. */
  file: string;
  tell: (locked: boolean) => void;
};

/** Tell whether the file is locked by one page that doesn't let go. Returns the stop, which tells `false`. */
export const watchFileLocked = ({ locks, file, tell }: Options): (() => void) => {
  if (!locks) return () => undefined;
  const fileLock = LOCK_PREFIX + file;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let holder: string | undefined;
  /** How many looks in a row saw that holder, and not how long: the page may have slept in between. */
  let looks = 0;
  let warned = false;

  const look = async () => {
    try {
      const { held, pending } = await locks.query();
      if (stopped) return;
      const now = held?.find((lock) => lock.name === fileLock)?.clientId;
      const isWaitedFor = !!pending?.some((lock) => lock.name === fileLock);
      if (!now || !isWaitedFor) looks = 0;
      else looks = now === holder ? looks + 1 : 1;
      holder = now;
      tell((looks - 1) * LOOK_EVERY_MS >= LOCKED_AFTER_MS);
    } catch (e) {
      // Nothing to tell.
      if (!warned) console.warn("Couldn't check whether another page keeps the notes locked", e);
      warned = true;
    }
    if (!stopped) timer = setTimeout(() => void look(), LOOK_EVERY_MS);
  };
  void look();

  return () => {
    stopped = true;
    clearTimeout(timer);
    tell(false);
  };
};
