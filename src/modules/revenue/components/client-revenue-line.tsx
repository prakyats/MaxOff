import { ClientRevenueRow } from "./client-revenue-parts";
import { ClientRevenueShow } from "./client-revenue-show";

/**
 * The Owner's money line on a client (v4.16, the calm Clients; owner 23 Dec 2026: "one money line,
 * hidden until Show"): this month's revenue of that client, a list row beside its month and tasks.
 *
 * **The figures load on Show**: this server part reads nothing and holds no figure, so no amount is
 * in the page's HTML or payload, a prefetch, the router's cache, the service worker or a screenshot.
 * The page draws it only for a viewer with `finance.view` (the Owner): an Admin's page has no line and
 * no word of it, and the address refuses anyone else (invariant 2).
 */
export function ClientRevenueLine({ clientId }: { clientId: string }) {
  return (
    <li data-slot="client-revenue">
      <ClientRevenueShow
        clientId={clientId}
        loading={<ClientRevenueRow state={{ kind: "loading" }} />}
      >
        <ClientRevenueRow state={{ kind: "masked" }} />
      </ClientRevenueShow>
    </li>
  );
}
