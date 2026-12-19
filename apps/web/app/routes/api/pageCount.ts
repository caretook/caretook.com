import type { Route } from "./+types/pageCount";

import { handlePageCount } from "~/.server/api";
import { pageAt } from "../marketing/site/pages";

// The public pages' view count (web only).
export const action = ({ request }: Route.ActionArgs) => handlePageCount(request, { pageAt });
