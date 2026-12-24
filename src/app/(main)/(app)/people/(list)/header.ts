/** What People is for, behind the title's ⓘ on a phone; its loading screen has the same. */
export function peopleHelp(canManage: boolean): string {
  return canManage
    ? "Add employees and freelancers, set roles and job titles, deactivate or reactivate."
    : "Everyone on the team, with their role and job title.";
}
