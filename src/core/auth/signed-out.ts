/**
 * A tap from a page whose session has ended (v7.5, ARCHITECTURE §18.5). The proxy answers it with
 * these words, 401 and `text/plain`, and Next hands them to the action's caller as the error's
 * message. So the page stays as it is, with what was typed, and `AppUpdatedNotice` says so with the
 * way to sign in; nothing is sent again by itself. A caller that isn't `useAction` takes the answer
 * through `unlessSignedOut`.
 */
export const SIGNED_OUT_ANSWER = "Signed out of MaxOff";
/** The answer's status. Nothing else in the app answers an action with it. */
export const SIGNED_OUT_STATUS = 401;

export const SIGNED_OUT_TITLE = "You're signed out";
export const SIGNED_OUT_DESCRIPTION =
  "Sign in to carry on. What you typed is still here; copy it first.";
/** The same, beside what was tapped, where a screen says itself why it didn't work. */
export const SIGNED_OUT_MESSAGE = `${SIGNED_OUT_TITLE}. Sign in to carry on.`;

export function isSignedOutError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  return (error as { message?: unknown }).message === SIGNED_OUT_ANSWER;
}

/**
 * For an action called outside `useAction` (`useActionState`, a transition of its own), where what it
 * throws would put the error page in the screen's place: signed out, this gives null instead, and the
 * caller leaves the screen, and what was typed, as it is. Anything else goes on as it was
 * (`signed-out.test.ts` names every file that does this).
 */
export async function unlessSignedOut<T>(answer: Promise<T>): Promise<T | null> {
  try {
    return await answer;
  } catch (error) {
    if (isSignedOutError(error)) return null;
    throw error;
  }
}

/** The sign-in page, coming back to this one afterwards. */
export function signInFromHere(): void {
  const { pathname, search } = window.location;
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a document load: what the app holds here belongs to the session that ended
  window.location.assign(`/login?next=${encodeURIComponent(`${pathname}${search}`)}`);
}
