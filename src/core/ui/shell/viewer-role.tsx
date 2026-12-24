"use client";

import { createContext, type ReactNode, use } from "react";

import type { ShellRole } from "./viewer";

/** Who the shell is drawn for. The `(app)` layout gives it; nothing here is a permission. */
const Viewer = createContext<{ role: ShellRole; name: string } | null>(null);

export function ViewerRole({
  role,
  name,
  children,
}: {
  role: ShellRole;
  name: string;
  children: ReactNode;
}) {
  return <Viewer value={{ role, name }}>{children}</Viewer>;
}

/** The variant of whoever is signed in, of those a loading screen has (`ByRole`). */
export function RoleSwitch({ variants }: { variants: Partial<Record<ShellRole, ReactNode>> }) {
  const role = use(Viewer)?.role;
  // A role whose variant is nothing gets nothing; one that has none gets the nearest.
  if (role && role in variants) return variants[role];
  if ("admin" in variants) return variants.admin;
  return "staff" in variants ? variants.staff : variants.owner;
}

/** "Hello, Asha" in a loading screen, as the page says it: the shell knows the name already. */
export function ViewerFirstName() {
  return use(Viewer)?.name.trim().split(/\s+/)[0] ?? "";
}
