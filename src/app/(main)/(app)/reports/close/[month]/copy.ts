/**
 * The close screen's header line (v3.5 U4; every report since 22 Dec 2026), shared with its
 * loading screen so the header does not change when the page arrives (ARCHITECTURE §14.1). It names
 * no month and no state: the loading screen is drawn before the page has checked who is asking.
 */
export const CLOSE_DESCRIPTION =
  "Closing saves the month's reports as they are: Revenue, Month, Tasks by person and Client work. Work stays editable; Correct saves a new version.";

/**
 * The reports whose closed month opens this screen, besides Revenue (owner 22 Dec 2026): Back
 * names and returns to the one it was tapped on, on the loading screen too.
 */
export const CLOSE_FROM = [
  { path: "/reports/month", label: "Month" },
  { path: "/reports/people", label: "Tasks by person" },
  { path: "/reports/client-work", label: "Client work" },
];
