# soft: handoff

Branch `soft`, v4.26.0, on top of `your-answers` (v4.25.0). **Soft, the laptop's look**, for every role. Decision: ADR-0021. Values and habits: DESIGN.md §9. The owner approved every page on 24 Dec 2026 ("Also approved all the soft look designs").

## How it is built
- **Who gets it:** `data-look="soft"` on `<html>` (`src/app/(main)/layout.tsx`) and one media rule, `(width > 48rem) and (hover: hover) and (pointer: fine)`, in `soft.css`, in the `soft:` variant (`globals.css`) and in `useSoftLook()` (`core/ui/viewport/use-soft-look.ts`). `soft-look.test.ts` keeps them the same.
- **Step 1, nobody sees a change:** the shared parts read their heights, corners, fills and type from values (`--button-h`, `--row-h`, `--title-size`, `text-name`, `text-group`…). **Step 2:** `soft.css` gives those values a laptop's numbers.
- **Without Soft:** take `data-look="soft"` out of `layout.tsx`, and every screen looks as it did. One line, no data.
- `soft.css` stands outside every layer and wins over classes, `soft:` ones too. A shared part's look belongs there (its size budget), and so does a page's wish for another size.
- **A line that says something is no sheet's edge.** In light a `bg-card border` gets a white edge; a choice's box (a `label`) and "Drop to upload" (`border-control-border`) keep their own. A new state on such a card needs one of the two, or a line in `soft.css`.
- **The strip under the bell** takes the mouse where it is solid and once the page is scrolled 36 px, so nothing hidden can be pressed (`soft-strip-solid`).
- **The day opened from the month** is the one place that draws other parts: `day-soft.tsx`. Its words come from the release's own `CrewDay`.

## What differs from the page without Soft, on purpose
1. No dot inside a coloured label (owner, 24 Dec).
2. The day window from the month: two sides, full names, the kind of a booking, "Busy", "Due" before a deadline.
3. Help: the bell is "at the top right"; "marked red" and "marked amber" where it said "a red dot", "an amber dot" (owner, 24 Dec).
4. Red words a little lighter in dark (owner, 24 Dec).

## When a neighbour's work is joined
- A new height for a button, a field or a row: `--button-h`, `--field-h`, `--row-h`. A list's name `text-name`, a group's heading `text-group`; both outside `cn`, which takes them for colours.
- `e2e/helpers.ts` has `inSoft(page)` for a test that measures a size.
- The tools that compared the pages word for word and pixel by pixel are not in this repository.
