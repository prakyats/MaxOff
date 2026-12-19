# fix-v471: handoff

Branch `fix-v471`, from `main` 8d8b948 (#232 merged). The advisor's brief of 19 Dec 2026: the follow-ups out before Monday 21 Dec.

## Items
1. **The tab title while a task opens.** Done. The task page sets the tab from the title it already has (`TabTitle`, `src/core/ui/composites/tab-title.tsx`, no read) and marks its address settled. The task's `loading.tsx` sets "Task · MaxOff" unless that address's page already did (`LoadingTabTitle`). Both use layout effects, so the title changes in the commit that changes the address. Spec: `tab-title.spec`, every frame through All tasks → A → B (app router), back, forward and a prefetched row tap. While a task or its skeleton is on screen, the tab says "Task", the address's task or the task shown. Fails 3/3 on the old code. Metadata streaming is untouched.
2. **The Leave out button lingering after "Left out".** Done. `HandinLeaveOut` hides its button once the file is marked left out on this device (`useLeftOut`). Spec: in the list-row test, no Leave out on the row within 0.5 s of the tap (fails on the old code).
3. **The lost tap at "Starting…" → "Uploading 0%".** Done. The adder row keeps one `HandinLeaveOut` whether or not the file id is known: a null id stops the file here without a confirm, a known id opens the confirm. React keeps the same button element. Spec: the button's element is the same before and after the id arrives (fails on the old code).

## Next
pnpm check + touched specs → push approval with the full sha → PR → one full run (A/B inside) → walk rehearsal on the preview (laptop + 375) → READY.
