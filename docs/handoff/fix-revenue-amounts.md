# fix-revenue-amounts (advisor, 22 Dec 2026, 21:55): goes with v4.10.2, or with the calm Today

From main c4de3b8f. No migration, read, permission, rule or word changes: a few class lists, one name for the tests, two tests.

## What was wrong
On every laptop width, Revenue cut the end of its longer amounts: By category and By client gave "₹x of ₹y" a column of 110 px
(the drawing's), and the card's edge took what did not fit. From ₹1 lakh on both sides the last digit went: "₹1,72,400 of ₹1,90,00".
An amount without its last digit is a wrong amount. Shorter ones ran past the column too, so they did not line up: on a laptop
"₹0 of ₹0" ended at 651 px, "₹12,500 of ₹20,000" at 661 (the owner saw 14 px on his) and the largest at 698.

## What it does
- **The figure's column** holds "₹99,99,999 of ₹99,99,999" (10rem) and grows with a longer one, so nothing is cut at any amount or text
  size, and every row ends on the same edge from ₹0 to a crore. At 1280 the bar beside it is 116 px (166 before).
- **From 1024 to 1279** the row is the phone's: name and figure on one line, the bar under them. The three cells never fitted there
  (the bar was 12 px wide at 1024); now it is the card's full width.
- **Month, Expenses to pay:** a person's "₹99,99,999 · 12 claims" wraps where it ended in "…" (at 1024 only, with very large sums).
- **Month, To pay:** a very long amount grows to the left, so the column keeps one edge.
- The loading outline uses the same class lists, so it follows.

## Checked
Every amount on Revenue (23) and Month (10) at 360, 375, 430, 768, 1024, 1100, 1280, 1366, 1440 and 1920 px, up to ₹99,99,999 of
₹99,99,999, and a client at ₹1,99,99,998. Also whole, before and after: Reports' Money card, a client's lines in their sheet, a project's Billing.

**Tests:** `expectAmountsWhole` (`e2e/helpers.ts`: `scrollWidth` against `clientWidth` for every box around an amount, and it fails when it
finds no amount) and `expectOneRightEdge` (the words' own right edge, one pixel), used by "no amount is ever cut…" in
`revenue.spec.ts` (₹0, ₹12,500 of ₹20,000, ₹99,99,999 and ₹1,99,99,998, in a past month of its own a project, 8 to 10 months back) and in
`month-summary.spec.ts` (₹99,99,998.50 to pay). On main both fail on a laptop, each rule on its own too.

## Left as it is
- Month's "To pay" column keeps the locked grid's 80 px; it holds ₹99,99,999, and more leans into the gap on its left.
- "Last 6 months" shows a closed month's figure of today beside "Closed 2 Dec · v1": fixed with the month close release.

## Release note line (the Owner)
**"Amounts on Revenue are whole, and line up.** On a laptop, amounts of ₹1 lakh and more lost their last digit in By category and
By client."
