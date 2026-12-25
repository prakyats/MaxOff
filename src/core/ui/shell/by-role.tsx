import type { ComponentType } from "react";

import { HeadFirst } from "./head-first";
import { RoleSwitch } from "./viewer-role";
import { SHELL_ROLES, type ShellRole } from "./viewer";

/** What a loading screen that differs by role is drawn from: the role, and nothing else. */
export type RoleOutline = ComponentType<{ role: ShellRole }>;

/**
 * A loading screen that differs by role, without asking who is signed in: every variant goes along, and
 * the shell, which knows the role once it stands, shows the one that fits (`viewer-role.tsx`). So the
 * outline never waits for the member's row: inside the app it stands with the tap, and on a cold opening
 * it is in the first piece (ARCHITECTURE §14.1).
 *
 * **Every role's variant is sent to everyone**, so an outline holds no data: grey boxes, and at most the
 * app's own words (a report's description, a Settings section), never a person, a client or an amount.
 * `roles` are those the page is for; anybody else sees the last-resort variant until the page sends them
 * away.
 */
export function ByRole({
  outline: Outline,
  roles = SHELL_ROLES,
}: {
  outline: RoleOutline;
  roles?: readonly ShellRole[];
}) {
  return (
    <HeadFirst>
      <RoleSwitch
        variants={Object.fromEntries(
          roles.map((role) => [role, <Outline key={role} role={role} />]),
        )}
      />
    </HeadFirst>
  );
}
