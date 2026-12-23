import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LeaveWaiting } from "@/core/ui/composites/leave-waiting";

describe("LeaveWaiting (a leave request still waiting, owner 22 Dec 2026)", () => {
  it("is the amber hourglass, with the words on hover and for a screen reader only", () => {
    const html = renderToStaticMarkup(<LeaveWaiting />);
    expect(html).toContain("lucide-hourglass");
    expect(html).toContain("text-attention");
    expect(html).toContain('title="Leave requested"');
    expect(html).toContain('<span class="sr-only">Leave requested</span>');
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
  });
});
