// How a typed name is tidied and folded, shared by the names a group keeps
// (tags, symptoms, roles, lab tests). Each of those has its own key function
// over this: stored ids are made from some of them, so a change here changes ids.

/** Trimmed, with runs of spaces made one. */
export const singleSpaced = (text: string) => text.trim().replace(/\s+/g, " ");

/** For comparing: `singleSpaced`, in lower case, the same in every locale. */
export const foldText = (text: string) => singleSpaced(text).toLocaleLowerCase("en-US");
