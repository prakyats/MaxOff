/** The Clients list's help (the phone's ⓘ), shared with its loading screen so its bar never changes. */
export function clientsHelp(owner: boolean): string {
  return owner
    ? "Every client, what is late first. New clients start as drafts."
    : "The clients you run, what is late first.";
}
