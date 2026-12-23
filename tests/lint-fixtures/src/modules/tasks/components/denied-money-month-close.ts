// Closing a month, building its snapshot and every read of it are money (v3.5 U2; ADR-0007 amendment
// 2026-11-25), the saved reports without an amount included (22 Dec 2026).
export const wrong = [
  "month_close",
  "month_snapshot_build",
  "month_snapshots_read",
  "month_close_states",
  "month_saved_report",
];
