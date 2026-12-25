import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ByRole } from "./by-role";
import { SHELL_ROLES, type ShellRole } from "./viewer";
import { RoleSwitch, ViewerFirstName, ViewerRole } from "./viewer-role";

// One turn of the server's loop before it is drawn (`head-first.tsx`): nothing to see.
vi.mock("./head-first", () => ({
  HeadFirst: ({ children }: { children: React.ReactNode }) => children,
}));

const Outline = ({ role }: { role: ShellRole }) => <p>{`for ${role}`}</p>;

const seenBy = (role: ShellRole, node: React.ReactNode) =>
  renderToStaticMarkup(
    <ViewerRole role={role} name=" Asha Rao ">
      {node}
    </ViewerRole>,
  );

/** A loading screen that differs by role, chosen by the shell: nobody is asked who is signed in. */
describe("ByRole", () => {
  it("shows each role its own outline, and only that one", () => {
    for (const role of SHELL_ROLES) {
      expect(seenBy(role, <ByRole outline={Outline} />)).toBe(`<p>for ${role}</p>`);
    }
  });

  it("a role the page is not for gets the nearest until the page sends them away", () => {
    expect(seenBy("staff", <ByRole outline={Outline} roles={["owner", "admin"]} />)).toBe(
      "<p>for admin</p>",
    );
  });

  it("a role whose variant is nothing gets nothing, never another role's", () => {
    const variants = { owner: <p>the Owner&apos;s line</p>, admin: null };
    expect(seenBy("owner", <RoleSwitch variants={variants} />)).toContain("Owner");
    expect(seenBy("admin", <RoleSwitch variants={variants} />)).toBe("");
    expect(seenBy("staff", <RoleSwitch variants={variants} />)).toBe("");
  });

  it("says the viewer's first name as the page does", () => {
    expect(seenBy("staff", <ViewerFirstName />)).toBe("Asha");
  });
});
