import { backgroundGet } from "@/core/http/background-route";

import { readNewProjectLists } from "./read";

/**
 * The lists New project chooses from, read as its button is reached
 * (a pointer over it, a finger or the keyboard on it; the calm Clients, owner 23 Dec 2026). A
 * background call (ARCHITECTURE §4.4): the button sends it with a plain request, never a server action.
 */
export const dynamic = "force-dynamic";

export const GET = backgroundGet(() => readNewProjectLists());
