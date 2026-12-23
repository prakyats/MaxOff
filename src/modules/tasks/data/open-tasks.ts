import "server-only";

/**
 * Every list of open or of finished tasks goes through one of these two (`tests/open-tasks.test.ts`
 * holds the reads to it). They say it twice: by the state, and by the dates that go with it. A task is
 * completed exactly when it has `completed_at` and cancelled exactly when it has `cancelled_at` (two
 * checks on the table, pgTAP 239), so the dates change nothing in what a list shows. They change what
 * the database has to look at: it may test an empty date before it asks who may see the task, and a
 * state only after. So a list of what is open stays as quick however many tasks are finished
 * (`tasks_open_due_idx`, `tasks_finished_updated_idx`; migration task_list_indexes, DATA-MODEL §2).
 */
type TaskQuery = {
  not(column: "state", operator: "in", value: string): TaskQuery;
  in(column: "state", values: ("completed" | "cancelled")[]): TaskQuery;
  is(column: "completed_at" | "cancelled_at", value: null): TaskQuery;
  or(filters: string): TaskQuery;
};

/** Open: neither completed nor cancelled. A filter answers the query it was put on, so its type stays. */
export function onlyOpen<Q>(query: Q & TaskQuery): Q {
  return query
    .not("state", "in", "(completed,cancelled)")
    .is("completed_at", null)
    .is("cancelled_at", null) as Q;
}

/** Finished: completed or cancelled. */
export function onlyFinished<Q>(query: Q & TaskQuery): Q {
  return query
    .in("state", ["completed", "cancelled"])
    .or("completed_at.not.is.null,cancelled_at.not.is.null") as Q;
}
