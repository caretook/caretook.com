import stores from "./stores.json";

/** The phones that have the app while one store alone lists it, for `<StoreListed in="one">`. */
export const listedPhone = stores.ios ? "an iPhone or iPad" : "an Android phone";
