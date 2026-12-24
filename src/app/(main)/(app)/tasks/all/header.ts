/** The back control, shared with the loading screen: a Back while the page loads goes to the same place. */
export const ALL_TASKS_BACK = {
  href: "/tasks",
  label: "Tasks",
  // "‹Name›'s tasks" on a person's month opens this page (owner 23 Dec 2026).
  from: [{ path: "/people/*", label: "Month" }],
};
