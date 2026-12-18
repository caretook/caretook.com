import type { Route } from "./+types/route";

import { handleAppApiRequest } from "~/.server/appApi";

// /api/v1/* (web only): the API registered apps call, server to server, with
// a person's OAuth bearer token (@caretook/api's apps/v1 module). Every
// method reaches the handler, which answers 405 for one a path doesn't take.
export const loader = ({ request }: Route.LoaderArgs) => handleAppApiRequest(request);
export const action = ({ request }: Route.ActionArgs) => handleAppApiRequest(request);
