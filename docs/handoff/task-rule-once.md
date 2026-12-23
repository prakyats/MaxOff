# task-rule-once: handoff

Branch `task-rule-once`, on `main`. One migration: `20261223174000_task_rule_once` puts `(select auth.uid())` where
`app.task_visible()` had `auth.uid()`. Nothing else of its text changes, and nobody is told anything else. **The owner said yes on
23 December 2026 ("Yes, look up once")**, because it is the text of the rule that says who may see a task.

- **A second reader compared the old and the new rule (23 Dec 2026): safe.** With a database and a method of their own: 38 kinds of callers over
  11,227 task ids, the same answers as the old text and as an independent count; callers in any order on one connection too.
- **Some day:** add an invited member, a second organisation and a client whose Admin was demoted to pgTAP 240.
- **Why:** the database keeps one plan of the function on each connection, made when the first person asks. With the caller's id written into
  the conditions, the plan suited that first person. Now it is made for anybody, so the task list reads the same few pages for every role.
- **Proof:** pgTAP 240 (every kind of member against every kind of task, the text before beside the text now), 141 (every member and
  task there is), 200 (the rule for each role). And both texts were asked 678,624 questions on a year of test data, at 500, 2,000 and 9,390
  tasks, the Owner first on the connection and last: not one different answer.
- Expand-only: the same signature, attributes and grants. To undo it: the function's text from `v75_owner_own_task`.
