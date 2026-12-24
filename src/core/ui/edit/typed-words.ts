/**
 * What somebody has typed on this page and not sent (the owner's walk, 24 Dec 2026), so that nothing the app
 * does by itself is done over it (`own-reread.ts`). A field that says again what it said when the person came
 * to it, or that is gone with its form, holds nothing.
 */
type TextField = HTMLInputElement | HTMLTextAreaElement;

const FIELD =
  'textarea, input:not([type="checkbox"], [type="radio"], [type="file"], [type="button"], [type="submit"])';
const said = new Map<TextField, { before: string; inForm: boolean }>();
const unsent = new Set<string>();

const holding = () => {
  for (const field of said.keys()) if (!field.isConnected) said.delete(field);
  return [...said].filter(([field, { before }]) => field.value !== before);
};

/**
 * An open form: a dialog or a sheet with typed words. The screen under it is not read again by itself. A chat's
 * field is no form: what others write must keep coming in (`data-keeps-fresh`).
 */
export function openFormHoldsWords(): boolean {
  return holding().some(([, { inForm }]) => inForm);
}

/** Any words at all that loading the page anew would lose: a form's, a chat's, a message not sent yet. */
export function anyWordsHere(): boolean {
  return unsent.size > 0 || holding().length > 0;
}

/** Something sent that has not arrived, and is kept by this page alone. */
export function noteUnsent(owner: string, waiting: boolean): void {
  if (waiting) unsent.add(owner);
  else unsent.delete(owner);
}

/** Notes what each field says as the person comes to it. Returns what stops it. */
export function watchTyping(): () => void {
  const onFocus = ({ target }: FocusEvent) => {
    if (!(target instanceof HTMLElement) || !target.matches(FIELD)) return;
    const field = target as TextField;
    if (said.has(field)) return;
    const inForm =
      field.closest('[role="dialog"]') !== null && field.closest("[data-keeps-fresh]") === null;
    said.set(field, { before: field.value, inForm });
  };
  document.addEventListener("focusin", onFocus);
  return () => document.removeEventListener("focusin", onFocus);
}
