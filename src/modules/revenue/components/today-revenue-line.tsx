import { TODAY_REVENUE_ROW, TodayRevenueRow } from "./today-revenue-parts";
import { TodayRevenueShow } from "./today-revenue-show";

/**
 * The month's revenue on the Owner's Today (v2.5 "Revenue every day", kickoff 9 R5): **one line** in
 * the same card as Attendance (owner 22 Dec 2026, the calm Today): "December revenue" and "₹ ••• of
 * ₹ •••" (the link to Revenue), with a real "Show" button beside it.
 *
 * **The figures load on tap** (owner answer, v2.5 review): this server part is drawn from today's
 * IST date alone and reads nothing, so no amount is in Today's HTML or RSC payload (nor in a
 * prefetch, the router cache, the service worker or a screenshot). The tap is handled by client
 * code loaded **after the page** (`TodayRevenueShow`, `AfterPage`), so `/today`'s first-load JS
 * stays as it was; it reads the month's totals once (`GET /api/revenue/month-totals`, Owner only)
 * and shows them in the same box. A view control: no history entry, nothing kept.
 *
 * Today renders this only for a viewer with `finance.view` (the Owner); an Admin's Today has no
 * line, and the address refuses anyone else (invariant 2).
 */
export function TodayRevenueLine({ today }: { today: string }) {
  return (
    <li data-slot="today-revenue" className={TODAY_REVENUE_ROW}>
      <TodayRevenueShow
        today={today}
        loading={<TodayRevenueRow today={today} state={{ kind: "loading" }} />}
      >
        <TodayRevenueRow today={today} state={{ kind: "masked" }} />
      </TodayRevenueShow>
    </li>
  );
}
