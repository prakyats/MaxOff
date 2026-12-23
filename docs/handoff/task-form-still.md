# task-form-still (advisor, 22 Dec 2026): ships with the calm Tasks release

From main c4de3b8f. No migration, read, permission or money change. **Waits for the owner's yes on one picture** (23 Dec,
morning): in Edit, the names stand without "Free" or "On leave" on them.

## What was wrong
New task and Edit ask how the day of the people on the task looks, and the answer moved the form as it landed: a click aimed at
Reminders hit the field below (20 Dec). "Checking their day…" had a line of its own that came and went, a word on a name
pushed "Add a person" along, and a warning added a line in the form and one above the buttons.

## What it does
An answer is **late** when the people were on the task before it came: Edit opening, or the day changed after they were picked.
From the asking until the people or the day change again:
1. **The names take no word.** What is wrong is said in the line under them: "Ravi Kumar: On leave on 31 Dec".
2. **That line stands in the hint's place** ("The primary owner marks it done.", or "Marks it done." under Primary owner), as
   "Checking their day…" does while it runs.
3. **The line and the summary above the buttons keep the room of what may come:** one warning each for two people, or one
   clash. The room is the words themselves, laid out unseen (`visibility: hidden`, `aria-hidden`, not selectable), so it fits
   whatever the letters' width or the text size.

In the usual order, day first and then people, nothing is late: the words stand on the names as approved in v6.0, and no room is
kept. A screen reader now hears the answer (`aria-live`).

**Still adds a line:** more than that room at once (two warnings for one person, two clashes, a third person's).

**The people list was not part of it, and the first release note promised too much** (the owner's walk of v4.13.0, 23 Dec: in
Edit, names moved 16 and 32 px half a second after the form had opened; live did the same, by more). The form's side and the
window stay still; the list sorted itself as the answer landed. **Mended in v4.15.0 for Edit** (`day-check.ts`): the task's days
are asked for as its ⋯ opens (`askAheadFor`; whoever may edit, once an opening, one small read, its code loaded with that tap;
the answer serves only the Edit of that task, for 15 seconds, else the form asks for itself), so the list is drawn once, in its
groups; when the answer is later than the form, the list is its outline until then (`PickerOutline`), never names that move.
A day changed in the form is asked again, as before. **New task stays as it was:** the list sorts itself when its date is set.
Test: `e2e/tasks.spec.ts`, "a person in the people list never moves once their name is there" (each name's place, frame by
frame, the answer held 1.5 s; a shoot and a deadline).

**Since 23 Dec, on `calm-tasks`:** who is **Busy** on a deadline's day is said in that line too, everyone on one line ("Ravi Kumar,
Kiran Rao: Busy on 31 Dec") or first on that person's own warning ("Busy · 5 tasks already due on 31 Dec"), so no word of the names
is lost and nobody takes two lines (`dayNotes`, `busyOn`). A word only: never counted, never recorded.

**Cost to the eye:** "Free" is not on the names in Edit (it is in the people list); two people, or a shoot, keep one
or two blank lines there. The other way tried, keeping each name's room for its longest word, put "Add a person" on a row of its
own on a phone in every Edit.

## Where
- `task-form-dialog.tsx`: `late` beside `checking`; `dayCheck` and `checkRoom` before the deadline's lines; the names' `short`; the
  Primary owner field and the hint, now `PeopleLine`; the summary above `ActionStatus`; `WarningWords`, `SummaryWords` and
  `PeopleLine` after `TaskForm`.
- `domain/warnings.ts`: `WarningLine`, `widestWarnings` (the longest the check can say).
- Tests: `e2e/tasks.spec.ts` (`staysPut` and two tests: one and two people, 100, 150 and 200 %, letters 3 % wider, everyone free,
  everyone "Leave requested", no answer; Edit with a shoot), `tests/warnings.test.ts`. Both e2e tests fail on main's form.
- WORKFLOWS §3.1 "The people chosen". The guide says nothing of words on the names: no change.

## Release note line, for the calm Tasks' section
Owner and Admins: **"In New task and Edit, the form stays still while MaxOff checks someone's day.** The answer used to push the form down, so a
tap could land on the wrong field. In Edit, what is wrong with someone's day is said once, under the names."

## If the owner says no
The words can stay on the names in Edit with their room kept: `short` without `!late`, and an unseen copy of each name with
its longest word beside it (built and tested on 22 Dec, then replaced).
