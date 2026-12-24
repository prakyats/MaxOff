import { publicAppRouterInstance } from "next/dist/client/components/app-router-instance";

/**
 * The one place where `router.refresh()` is made the app's own (`reread.ts`). `useRouter()` hands every
 * caller a copy of the router made while it renders, so its `refresh` is put in place as this file loads,
 * before the first screen is drawn: a file of the root layout's (`NavProgress`), which React waits for.
 */
const routers = publicAppRouterInstance.refresh;
let instead: (() => void) | null = null;
let asBefore = false;

if (typeof window !== "undefined") {
  publicAppRouterInstance.refresh = () => (asBefore ? routers : (instead ?? routers))();
}

/** The router's own refresh. */
export function routerRefresh(): void {
  routers();
}

/**
 * For "Try again" on an error screen: Next refreshes and draws what failed once more in one step
 * (`retry`), so there the router's own refresh is right. No screen is kept while it waits.
 */
export function asTheRouterDoes(run: () => void): void {
  asBefore = true;
  try {
    run();
  } finally {
    asBefore = false;
  }
}

/** From here on every `router.refresh()` runs `ask`; returns what gives the router its own back. */
export function refreshThrough(ask: () => void): () => void {
  instead = ask;
  return () => {
    if (instead === ask) instead = null;
  };
}
