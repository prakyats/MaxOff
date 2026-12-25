"use client";

import { usePathname } from "next/navigation";

import { cn } from "@/core/lib/utils";
import { ViewLink } from "@/core/ui/composites/view-link";

/**
 * A client's two views (the calm Clients, owner 23 Dec 2026): **Work**, what is late and next, its
 * projects and whom to call, and **About**, everything there is to look up. Tabs are view controls
 * (ARCHITECTURE §14.2 d): they replace the URL, so back leaves the client. The client's history is the
 * header's History sheet (v1.8 consistency sweep), and its tasks one line on Work that opens All tasks
 * filtered to it (kickoff 7 decision 20). The old Projects and Brand addresses redirect here.
 */
export function ClientTabs({ clientId }: { clientId: string }) {
  const pathname = usePathname();
  const tabs = [
    { label: "Work", href: `/clients/${clientId}` },
    { label: "About", href: `/clients/${clientId}/about` },
  ];
  return (
    <nav
      aria-label="Client"
      data-slot="client-tabs"
      className="bg-muted mb-4 grid grid-cols-2 gap-1 rounded-lg p-1 md:inline-grid md:w-[16rem]"
    >
      {tabs.map(({ label, href }) => (
        <ViewLink
          key={href}
          href={href}
          scroll={false}
          aria-current={pathname === href ? "page" : undefined}
          className={cn(
            "focus-visible:ring-ring rounded-segment flex min-h-11 min-w-0 items-center justify-center px-1 text-center text-sm font-medium break-words outline-none select-none focus-visible:ring-2",
            pathname === href
              ? "bg-segment text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground active:bg-background/60",
          )}
        >
          {label}
        </ViewLink>
      ))}
    </nav>
  );
}
