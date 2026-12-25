# ADR-0021: Soft, the laptop's look

- **Status:** accepted
- **Date:** 2026-12-22. The owner chose it among four whole styles drawn on MaxOff's real screens, then
  on the finished sample: "yes, that is the soft look which I was aiming for" (dark) and "Light is right
  too" (light). For a laptop only: "The phone look will stay as it is." On 24 Dec, after every page had been
  shown live beside Soft: "Also approved all the soft look designs."

## Context

MaxOff's look is written in tokens and shared parts (DESIGN.md), so a whole laptop can change from one
place, if the few parts that typed their own shape read a value instead. Two things made this a decision
and not a repaint:

- **Glass is paid for in scrolling.** Drawn literally, with every sheet blurring what is behind it, a
  frame costs 6 to 8 times today's. Nothing ever passes behind a list, so that blur is never seen.
- **The phone must not move.** The owner decided against glass there, and the phone is where most of the
  team works.

## Decision

1. **A laptop only:** `(width > 48rem) and (hover: hover) and (pointer: fine)`: the layout with the side
   menu, and a mouse or a trackpad as the main pointer. A touch laptop's main pointer is its trackpad, so
   it gets Soft. A phone held sideways, a tablet of any size and a window of 768 px or less do not.
   Never `any-pointer` (a phone with a stylus matches it), never `isFinePointer()` (it refuses a touch
   laptop). The rule is written three times, in `soft.css`, in the `soft` variant and in `useSoftLook()`; a
   unit test keeps them the same.
2. **One block of values** (`src/app/(main)/soft.css`), switched on by `data-look="soft"` on `<html>`.
   Without that one line every screen looks as it did.
3. **Painted, not blurred.** Two dull lights stand behind the page's top corners on one layer as big as the
   window, which never moves (owner, 24 Dec: they had scrolled with the page, came up from below and were gone
   further down). There is none at the foot, and from half way down the page is even (owner, 24 Dec: "The
   bottom purple / light pink glow feels like a distraction. Top left and top right are fine"). Lists let a
   little of it through. The strip under the bell and the page's scrollbar
   show the same light, so nothing cuts it. The one blur left is the veil behind an open panel or window,
   there before. Measured on All tasks with 300 rows, the processor 4 times slower: as many frames and as
   long ones as before.
4. **Shape.** What a hand presses is round; a list is a 24 px sheet, a window or panel 32 px. Marks (a
   checkbox, the logo tile) stay 6 px, so a checkbox never looks like a radio button.
5. **The quiet button is a filled pill with no outline** (amends ADR-0015's `secondary`, "neutral
   outline, ≥ 3:1", on a laptop). Its words carry it, 7:1 or more. WCAG 1.4.11 asks 3:1 of an edge only
   when the edge is what tells you it is a button. `prefers-contrast: more` gives the outline back.
6. **Everything else in ADR-0015 stands:** one solid button per layer, green for a final yes, red only
   for urgent or final, the red outline on a view that hides work.
7. **A state in a shared row is a tinted pill with its word** ("4 days late"), in place of a dot and the
   word, and **no coloured label has a dot inside** (owner, 24 Dec). A dot that stands alone stays. Colour is
   still never alone.
8. **Type by role:** a page's title, a group's heading, a row's name, its one fact. DESIGN §2's six steps
   stay for everything else.
9. **The frame floats:** the bell sits 14 px off the edges (the menu did too; since the owner's walk of 24 Dec its side is the
   quieter part of the page, with a fine line: "Yes, build 2, fine line"), and the title moves up beside the
   bell, so everything under it starts 42 to 50 px higher. The title is 30 px (owner, 24 Dec; first 36).
10. **Less for whoever asked for less:** with `prefers-reduced-transparency` or `prefers-contrast: more`
    the lights go and every sheet is solid; with reduced motion a panel only appears.

11. **The day opened from the calendar's month** is the one place where Soft draws other parts than the
    phone (`day-soft.tsx`): work on the left, people on the right, as wide as its content, at most 60 % of the
    screen (owner, 24 Dec). The words are the same but for full names, the kind of a booking and "Busy".
12. **Red words** (`--destructive`: Reject, Withdraw, an error) are the red nearest to the phone's that reads
    at 4.5:1 on the brightest spot: #ff9498 in dark, #b61e23 in light (owner, 24 Dec). The solid red buttons
    keep theirs.
13. **What takes the keyboard's focus stops clear of what floats** (`scroll-margin` on `:focus-visible`).
14. **As dark as before, with depth** (owner, 24 Dec, after walking it: the layouts are fine, "colour choices,
    shadow depth" can look more premium, with good contrast; then "Keep the dark mode as dark as possible… Our
    old design was plain black, I wanted some depth"). Dark: a page as black as the look before Soft, greys all
    but neutral, and depth from three things only: the step from page to card to window, a line of light on an
    edge, a shadow by height. Once in `soft.css`, no page touched.

## Consequences

- One file holds the laptop's look; a list on the shared row (`CompactLine`, `ListRow`) takes it by
  itself. DESIGN.md §9 has the values and the four habits for a new screen.
- A new part must work in two looks. The unit test covers colours; shape is checked by eye on a laptop.
- What sticks to the top of a page reads `--app-top-bar-h` (56 px on a phone's values, 68 px in Soft),
  never a number; a height that stands for a button reads `--button-h`.
- **A page is looked at while it is scrolled, too, and with a real scrollbar.** Everybody had seen the pages from
  their top, in windows as tall as the page, where a light that scrolls away looks still. `soft-ground.spec.ts`
  reads the empty ground pixel by pixel at five scroll places, dark and light, at three widths.
- Text sits on see-through sheets, so its contrast depends on the light behind it. `soft-look.test.ts`
  checks every pair at the strongest light a word can meet.
- **`soft.css` stands outside every layer, so it wins over a page's own classes, `soft:` ones too.** A page
  that asks a shared part for another size says so in `soft.css` as well. In return a shared part's look costs
  no JavaScript: put it there, not in class names (each route has a size budget).
- The stylesheet grows by about 6 KB zipped, the scripts by 0.1 to 1.4 KB a page. No read.
