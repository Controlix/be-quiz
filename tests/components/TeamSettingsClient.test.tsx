import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { TeamSettingsClient } from "@/components/TeamSettingsClient";

describe("TeamSettingsClient Component", () => {
  it("renders initial heading, input value, and enabled save button when defaultTeamName is non-empty", () => {
    const html = renderToStaticMarkup(<TeamSettingsClient defaultTeamName="De Quizvrienden" />);

    expect(html).toContain("Standaard Ploegnaam");
    expect(html).toContain('value="De Quizvrienden"');
    expect(html).toContain("Opslaan");
    expect(html).not.toContain("Opgeslagen!");
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain('disabled=""');
  });

  it("disables the submit button when defaultTeamName is empty or whitespace", () => {
    const emptyHtml = renderToStaticMarkup(<TeamSettingsClient defaultTeamName="" />);
    const whitespaceHtml = renderToStaticMarkup(<TeamSettingsClient defaultTeamName="   " />);

    expect(emptyHtml).toMatch(/<button[^>]*type="submit"[^>]*disabled=""/);
    expect(whitespaceHtml).toMatch(/<button[^>]*type="submit"[^>]*disabled=""/);
  });

  it("renders expected input and submit button markup", () => {
    const html = renderToStaticMarkup(<TeamSettingsClient defaultTeamName="De Kwissers" />);

    expect(html).toContain('type="text"');
    expect(html).toContain('placeholder="bv. De Quizvrienden"');
    expect(html).toContain('value="De Kwissers"');
    expect(html).toContain('type="submit"');
  });
});
