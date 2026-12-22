# Runbook: the 10:00 rush test (staging only)

v7.0 unit 6, "Reliable anywhere" (ROADMAP v2.1 unit 6; owner Q5–Q7, 14 Nov 2026). The question it answers
is whether 20 people starting their day in the same minute all get through quickly, as the team does at
10:00 IST.

**Never production.** The test runs on staging, at night (22:00 to 23:45 or 00:05 to 07:00 IST), with 20 made-up people.
`scripts/lib/load-guard.mjs` refuses production's app (`*.maxoff.in` and its own Worker,
`maxoff.<account>.workers.dev`) and production's Supabase project. It also refuses any host other
than staging's Worker (`maxoff-staging`, or a `<branch>-maxoff-staging` preview of it) over https,
or this machine.

## Pass (owner Q6)

- **Every Start day goes through:** a 2xx from `attendance_start_day`, and the home screen answers 200
  afterwards.
- **None doubled:** each person has exactly one day today and exactly one `started` event, by the
  database's own count.
- **19 of 20 wait under 3 s.** The wait is the Start day call plus the home screen read again, which is
  the screen showing the started day.

Any compute upgrade the result suggests is the owner's cost decision, made with the numbers.

## The climb (23 Dec 2026)

That night 8 signed-in walks, started in the same minute, stopped staging's pages for about two minutes. So the test
climbs before the Start days: 2, 4, 6, 8, 12, 16, then 20 people open the app within the same two seconds (home, the
bar's four screens ahead, then each of the four), 15 s apart, with `/api/health` asked every 2 s.

- It stops climbing when a quarter of a step's pages are lost, or when health is slower than 5 s for a minute without a
  break (the advisor's rule). Then it waits, three minutes at most, for quick health before the Start days.
- The table says, step by step, how long pages and health took, and in one line from how many people pages were slower
  than 3 s and from how many they were lost.
- **`--climb-only`** (what the `load-test` job does now): it ends after the climb and only reads. No Start day is made, so
  nothing waits for the Owner in the morning.
- **What it says about production:** staging and production are both free Supabase projects of the smallest size (a
  "nano", ARCHITECTURE §19), on the same Worker plan, so a wall here is one the team can meet at 10:00.

## The people

- There are 20 Crew members, `load-01@rush-test.invalid` … `load-20@rush-test.invalid`, named
  "Rush test 01" … "Rush test 20". `.invalid` never delivers, so no email ever reaches anyone. They
  have no push subscriptions.
- `load-test-people` creates the ones that are missing and reactivates the rest.
- `load-test-people-off` deactivates them again. **Nothing is deleted** (invariant 9).
- While deactivated, they never appear in the team's lists, and perf-probe's "first active member" never
  picks one.
- A day starts once per IST date, so the test runs **once per night** with this set.

## Running it (GitHub Actions → Preview → Run workflow, on `main` or the release branch)

1. Announce the run on the release issue, with the time.
2. **Before 22:00 IST:** run `load-test-people` to make or reactivate the people.
3. **Between 22:00 and 23:30 IST, or 00:05 and 06:45 IST** (the Start days must land by 23:45 IST: the script refuses a run
   that could cross midnight into the next IST date, as Preview 45674894596 did at 23:59), Monday to
   Saturday and never while a speed probe is queued or running (check the Preview runs first; probe
   slots are the advisor's): run `load-test`.
   - It signs the 20 people in slowly first, one every 11 s, to stay inside GoTrue's limit of 30 sign-ins
     per 5 minutes per address. That takes about 4 minutes.
   - Then the climb (about 5 minutes). It ends there (`--climb-only`).
   - **The 20 Start days** (without that flag, spread over 60 s) run on another night, after the owner's walks: each one is a
     day waiting for the Owner (`pending_review`), first in Needs you, in the morning message's count too, and a deactivated
     person's day stays there. So that run has its own ending: the staging test Owner approves the 20 days in the app
     **before** `load-test-people-off`, and nothing is left waiting.
   - The table goes into the job summary, and the raw JSON is kept for 30 days. The log also tallies
     each step's answers, the Start day refusals in the database's words, and the home screen's
     redirects, so a failure is named without the JSON.
4. Run `load-test-people-off` to deactivate the people.
5. Copy the summary table into the release notes. **The first run is the baseline.**

## Locally, for correctness first (the decision sheet: "a local run against Docker comes first")

```sh
pnpm db:reset && pnpm build && pnpm start --port 3100 &
export SUPABASE_URL=http://127.0.0.1:54321
export SUPABASE_PUBLISHABLE_KEY=… SUPABASE_SECRET_KEY=…   # from `pnpm exec supabase status`
node scripts/load-10am.mjs people --count 20
node scripts/load-10am.mjs run --base http://localhost:3100 --count 20 --spread 10 --pace 0
node scripts/load-10am.mjs people --count 20 --off
```

The local times say nothing about staging. Only the PASS on "none doubled" and "all through" carries
over.

## Reading the result

- The runner is in the US and staging is a shared free Supabase project, so the times measure the test
  bed as much as the app. Report staging's own perf-probe numbers from the same evening beside the
  result.
- A failure with `40P01` (deadlock) or `40001` in the JSON is a bug in the Start day transaction, not
  load. Fix it at the cause.
- What is not tested: the server action. The Start day goes through PostgREST with each person's JWT,
  which is the same transition function the button calls. The decision sheet's five real phone
  contexts tapping the button are a follow-up (PROGRESS, Ideas).
