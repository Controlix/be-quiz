import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CapabilitiesProvider } from "@/features/capabilities";
import { SetPinClient } from "@/components/SetPinClient";
import { LoginPinClient } from "@/components/LoginPinClient";
import { EditQuizClient } from "@/components/EditQuizClient";
import { QuizEntryForm } from "@/components/QuizEntryForm";
import { FeedbackWidget } from "@/components/FeedbackWidget";
import { FlyerUploader } from "@/components/FlyerUploader";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/quizzes",
}));

const defaultCapabilities = {
  vision: false,
  icalExport: false,
  whatsappShare: false,
  emailRegistration: false,
  sharedGoogleCalendar: false,
  feedback: false,
  addressLookup: false,
};

function findUnassociatedLabels(html: string): string[] {
  const labels = html.match(/<label\b[^>]*>/gi) ?? [];
  return labels.filter((tag) => !/\bfor="[^"]+"/i.test(tag));
}

describe("Component Accessibility Contracts (renderToStaticMarkup)", () => {
  it("SetPinClient associates both PIN labels via matching for/id and omits autoFocus", () => {
    const html = renderToStaticMarkup(<SetPinClient memberName="Laura" />);

    expect(html.toLowerCase()).not.toContain("autofocus");
    expect(findUnassociatedLabels(html)).toEqual([]);

    const forIds = Array.from(html.matchAll(/<label[^>]*\bfor="([^"]+)"/gi), (m) => m[1]);
    expect(forIds).toHaveLength(2);
    for (const id of forIds) {
      expect(html).toMatch(new RegExp(`<input[^>]*\\bid="${id}"`));
    }
  });

  it("LoginPinClient omits autoFocus, uses a semantic group heading for member selection, and associates PIN label", () => {
    const listHtml = renderToStaticMarkup(
      <LoginPinClient
        members={[
          { id: "m-1", name: "Alice", hasPin: true },
          { id: "m-2", name: "Bob", hasPin: false },
        ]}
      />
    );

    expect(listHtml.toLowerCase()).not.toContain("autofocus");
    expect(findUnassociatedLabels(listHtml)).toEqual([]);
    const labelledByMatch = /role="group"[^>]*aria-labelledby="([^"]+)"/.exec(listHtml);
    expect(labelledByMatch).not.toBeNull();
    const headingId = labelledByMatch![1];
    expect(listHtml).toMatch(new RegExp(`<p[^>]*\\bid="${headingId}"[^>]*>.*Wie ben jij\\?`));

    const pinEntryHtml = renderToStaticMarkup(
      <LoginPinClient
        members={[{ id: "m-1", name: "Alice", hasPin: true }]}
        initialSelectedMemberId="m-1"
      />
    );
    expect(pinEntryHtml.toLowerCase()).not.toContain("autofocus");
    expect(findUnassociatedLabels(pinEntryHtml)).toEqual([]);
    const pinForMatch = /<label[^>]*\bfor="([^"]+)"/.exec(pinEntryHtml);
    expect(pinForMatch).not.toBeNull();
    expect(pinEntryHtml).toMatch(new RegExp(`<input[^>]*\\bid="${pinForMatch![1]}"`));
  });

  it("FeedbackWidget omits autoFocus, associates textarea label, and uses no unassociated <label> elements", () => {
    const html = renderToStaticMarkup(
      <FeedbackWidget defaultOpen={true} currentMemberName="Marc" />
    );

    expect(html.toLowerCase()).not.toContain("autofocus");
    expect(findUnassociatedLabels(html)).toEqual([]);

    const messageForMatch = /<label[^>]*\bfor="([^"]+)"/.exec(html);
    expect(messageForMatch).not.toBeNull();
    expect(html).toMatch(new RegExp(`<textarea[^>]*\\bid="${messageForMatch![1]}"`));

    const categoryGroupMatch = /role="group"[^>]*aria-labelledby="([^"]+)"/.exec(html);
    expect(categoryGroupMatch).not.toBeNull();
    expect(html).toMatch(new RegExp(`<p[^>]*\\bid="${categoryGroupMatch![1]}"[^>]*>Categorie</p>`));
  });

  it("EditQuizClient and QuizEntryForm contain no unassociated <label> tags on Stepper wrappers", () => {
    const editHtml = renderToStaticMarkup(
      <EditQuizClient quizId="q-1" teamId="t-1" currentCapacity={4} />
    );
    expect(findUnassociatedLabels(editHtml)).toEqual([]);
    expect(editHtml).toContain("Maximum Ploeggrootte Wijzigen");

    const entryHtml = renderToStaticMarkup(
      <CapabilitiesProvider capabilities={defaultCapabilities}>
        <QuizEntryForm />
      </CapabilitiesProvider>
    );
    expect(findUnassociatedLabels(entryHtml)).toEqual([]);
    expect(entryHtml).toContain("Max Spelers *");
  });

  it('FlyerUploader renders a native <button type="button"> for the upload dropzone trigger', () => {
    const html = renderToStaticMarkup(
      <CapabilitiesProvider capabilities={defaultCapabilities}>
        <FlyerUploader onExtractionComplete={vi.fn()} />
      </CapabilitiesProvider>
    );

    expect(html).toMatch(/<button[^>]*type="button"[^>]*>.*Flyer toevoegen \(optioneel\)/);
  });
});
