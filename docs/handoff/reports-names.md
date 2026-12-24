# reports-names: no name is cut in Tasks by person and Month (24 Dec 2026)

Small and of its own on `main` 15e57054: no migration, no read, no figure or order touched. Not pushed.

**Why they were cut:** both lists gave the person a fixed column (155 and 150 px with the photo in it, so 117 and
112 px for the name), while Done and the day strip beside it took all the room that was left.

- **Tasks by person:** the person column shares that room with Done; it is never under the 155 px it was. The words
  beside Done ("17 on time · 16 late · +27 helped") wrap too, should they ever be longer than their half.
- **Month, By person:** the person column goes up to 210 px (at a very large text size at least 18 % of the row), and the strip keeps its 308 at the least (at 1280 px it
  is 324, from 384).
- **Expenses to pay:** a long name takes a second line.
- Where there is no room (1024 px, a phone) a long name takes a second line; the row grows with it.

Left as it is: the names beside "2 days waiting" in Month's Team card are cut first on purpose (owner's drawing); the
link says them whole.

Test: `e2e/reports-glance.spec.ts` "a long name is whole…" (1440, 1280, 1024, 375, 430).
