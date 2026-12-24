/** All deliverables' help per role (the phone's ⓘ): the page and its loading screen share it. */
export function itemsHelp(owner: boolean): string {
  return owner
    ? "Every client's open deliverables, what is late first."
    : "The open deliverables of the clients you run, what is late first.";
}
