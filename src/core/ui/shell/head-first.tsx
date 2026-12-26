import type { ReactNode } from "react";

/**
 * Lets the page's head (its title) leave the server before what stands in here.
 *
 * An outline that asks for nothing would otherwise be written first, every role's variant of it, and the head
 * after it. Next draws the head outside every error boundary: a connection that breaks off before it has come
 * takes the whole app to "MaxOff couldn't load" instead of the page's own "Couldn't reach MaxOff"
 * (`lost-answer.spec.ts`). One turn of the server's loop, no read: the outline still comes with the first piece.
 */
export async function HeadFirst({ children }: { children: ReactNode }) {
  await new Promise<void>((resolve) => setImmediate(resolve));
  return children;
}
