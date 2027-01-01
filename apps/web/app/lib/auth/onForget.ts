// What a person leaves in this page's memory that the forget list (`forgetUserData`) can't name itself: the
// platform's wipe may not import a product's module, so the module adds its own clearing here as it loads, and
// the wipe runs whatever was added. In memory only: a module that never loaded holds nothing to clear.

const drops = new Set<() => void>();

/** Add a clearing to the forget list: run at sign-out and when another person opens the device's copy. */
export const onForget = (drop: () => void) => {
  drops.add(drop);
};

/** Run every clearing added; one that fails is logged and the rest still run. */
export const forgetAdded = () => {
  for (const drop of drops) {
    try {
      drop();
    } catch (error) {
      console.error("A clearing added to the forget list failed", error);
    }
  }
};
