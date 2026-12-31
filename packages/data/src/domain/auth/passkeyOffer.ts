// The web app's passkey page, after a sign-in without one: it asks for the
// account's passkey, or offers to set one up. The app's own links and the
// server's (the demo's email) are built here, and the page reads them here.

/** The page's path. */
export const PASSKEY_OFFER_PATH = "/passkey-offer";

/** The search param that says only to ask, and its value. */
const ASK_ONLY = { param: "ask", value: "1" };

/** The page as a returning visitor's link opens it: it asks for a passkey, and never offers to set one up. */
export const PASSKEY_ASK_URL = `${PASSKEY_OFFER_PATH}?${ASK_ONLY.param}=${ASK_ONLY.value}`;

/** Whether the page was opened only to ask (`PASSKEY_ASK_URL`). */
export const passkeyAskOnly = (search: URLSearchParams) => search.get(ASK_ONLY.param) === ASK_ONLY.value;
