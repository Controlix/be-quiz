import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AddGuestDialog } from "../../src/components/AddGuestDialog";

describe("AddGuestDialog Component", () => {
  it("renders when isOpen is true without autoFocus", () => {
    const html = renderToStaticMarkup(
      <AddGuestDialog isOpen={true} onClose={vi.fn()} onAddGuest={vi.fn()} />
    );

    expect(html).toContain("Gastspeler toevoegen");
    expect(html).toContain("Naam van gastspeler");
    expect(html).toContain("Toevoegen");
    expect(html.toLowerCase()).not.toContain("autofocus");
  });

  it("returns null when isOpen is false", () => {
    const html = renderToStaticMarkup(
      <AddGuestDialog isOpen={false} onClose={vi.fn()} onAddGuest={vi.fn()} />
    );

    expect(html).toBe("");
  });

  it("disables the header Sluiten button when isSubmitting is true", () => {
    const html = renderToStaticMarkup(
      <AddGuestDialog isOpen={true} onClose={vi.fn()} onAddGuest={vi.fn()} isSubmitting={true} />
    );

    expect(html).toContain('aria-label="Sluiten"');
    expect(html).toMatch(
      /<button[^>]*disabled=""[^>]*aria-label="Sluiten"|<button[^>]*aria-label="Sluiten"[^>]*disabled=""/
    );
    expect(html).toContain("Toevoegen...");
  });
});
