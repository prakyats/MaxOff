import { type Page } from "@playwright/test";

/**
 * Every loading screen `main` has held since the document began, in order: its name, or "bare" for one that
 * says nothing of its page. Before `page.goto`: `page.addInitScript(watchOutlines)`.
 */
export const watchOutlines = () => {
  const seen: string[] = [];
  Object.assign(window, { __outlines: seen });
  const look = () => {
    for (const each of document.querySelectorAll("main [aria-busy='true']")) {
      const name =
        (each.hasAttribute("data-late") ? "bare" : null) ??
        each.getAttribute("data-slot") ??
        each.getAttribute("aria-label") ??
        (each.textContent?.trim() === "Loading" ? "bare" : "unnamed");
      // React parks a late piece in a hidden box before it puts it in place.
      if (each.closest("[hidden]") === null && !seen.includes(name)) seen.push(name);
    }
  };
  new MutationObserver(look).observe(document, { childList: true, subtree: true });
};

export const outlines = (page: Page) =>
  page.evaluate(() => (window as unknown as { __outlines: string[] }).__outlines);
