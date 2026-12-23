import type { Route } from "./+types/route";

import { redirect } from "react-router";
import { contactsAddress } from "~/lib/providers/urls";

// Shared by web + native. `providers/*` and `setup/providers`: the addresses from before the list was
// called Contacts, so an old link or bookmark opens the same page at its new one.

/** The address bar's hash while a full page load is on this address: a router link's is unknown here. */
const hashOf = (url: URL) => (window.location.pathname === url.pathname ? window.location.hash : "");

export function clientLoader({ request }: Route.ClientLoaderArgs) {
  const url = new URL(request.url);
  throw redirect(contactsAddress(url, hashOf(url)));
}

export default function OldProviders() {
  return null;
}
