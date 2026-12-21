import { describe, it, expect } from "vitest";
import { validateQuizFields } from "../../src/lib/quizValidation";

describe("Quiz Input Validation", () => {
  it("rejects overlong titles, venue names, and addresses", () => {
    const longTitle = validateQuizFields({
      title: "A".repeat(101),
      address: "Opwijksestraat 22, 9280 Lebbeke",
    });
    expect(longTitle.isValid).toBe(false);
    expect(longTitle.errors.title).toBeDefined();

    const longVenue = validateQuizFields({
      title: "Quiz",
      venueName: "V".repeat(121),
    });
    expect(longVenue.isValid).toBe(false);
    expect(longVenue.errors.venueName).toBe("Zaalnaam mag maximaal 120 tekens bevatten");

    const longAddress = validateQuizFields({
      title: "Quiz",
      address: "A".repeat(201),
    });
    expect(longAddress.isValid).toBe(false);
    expect(longAddress.errors.address).toBe("Adres mag maximaal 200 tekens bevatten");
  });

  it("requires at least one non-empty venueName or address unless requireLocation is false", () => {
    const missingBoth = validateQuizFields({
      title: "Quiz",
      venueName: "   ",
      address: "",
    });
    expect(missingBoth.isValid).toBe(false);
    expect(missingBoth.errors.location).toBe("Vul minstens een adres of zaalnaam in");

    expect(
      validateQuizFields({
        title: "Quiz",
        address: "Opwijksestraat 22, 9280 Lebbeke",
      }).isValid
    ).toBe(true);

    expect(
      validateQuizFields({
        title: "Quiz",
        venueName: "Bij Peter thuis",
      }).isValid
    ).toBe(true);

    expect(
      validateQuizFields({
        title: "Quiz",
        venueName: null,
        address: null,
        requireLocation: false,
      }).isValid
    ).toBe(true);
  });

  it("rejects invalid email formats", () => {
    const invalidEmail = validateQuizFields({
      title: "Quiz",
      address: "Gent",
      organizerEmail: "invalid-email",
    });
    expect(invalidEmail.isValid).toBe(false);
    expect(invalidEmail.errors.organizerEmail).toBeDefined();
  });

  it("rejects adversarial long invalid emails in linear time without backtracking", () => {
    const adversarialEmail = "a@" + "b.".repeat(10000) + " ";
    const start = performance.now();
    const result = validateQuizFields({
      title: "Quiz",
      address: "Gent",
      organizerEmail: adversarialEmail,
    });
    const elapsedMs = performance.now() - start;

    expect(result.isValid).toBe(false);
    expect(result.errors.organizerEmail).toBeDefined();
    expect(elapsedMs).toBeLessThan(50);
  });

  it("accepts valid email and lengths", () => {
    const valid = validateQuizFields({
      title: "Quiz",
      venueName: "Zaal De Bron",
      address: "Kerkevijverstraat 19A, 9340 Lede",
      organizerEmail: "organisatie@quiz.be",
    });
    expect(valid.isValid).toBe(true);
  });

  it("accepts valid and bare-domain registrationUrl values", () => {
    expect(
      validateQuizFields({
        title: "Quiz",
        address: "Gent",
        registrationUrl: "https://forms.gle/abc123",
      }).isValid
    ).toBe(true);

    expect(
      validateQuizFields({
        title: "Quiz",
        address: "Gent",
        registrationUrl: "forms.gle/abc123",
      }).isValid
    ).toBe(true);
  });

  it("rejects unsafe or overlong registrationUrl values", () => {
    const unsafe = validateQuizFields({
      title: "Quiz",
      address: "Gent",
      registrationUrl: "javascript:alert(1)",
    });
    expect(unsafe.isValid).toBe(false);
    expect(unsafe.errors.registrationUrl).toBeDefined();

    const overlong = validateQuizFields({
      title: "Quiz",
      address: "Gent",
      registrationUrl: `https://quiz.be/${"a".repeat(500)}`,
    });
    expect(overlong.isValid).toBe(false);
    expect(overlong.errors.registrationUrl).toBeDefined();
  });

  it("accepts registrationNote up to 300 chars and rejects > 300 chars", () => {
    expect(
      validateQuizFields({
        title: "Quiz",
        address: "Gent",
        registrationNote: "A".repeat(300),
      }).isValid
    ).toBe(true);

    const tooLong = validateQuizFields({
      title: "Quiz",
      address: "Gent",
      registrationNote: "A".repeat(301),
    });
    expect(tooLong.isValid).toBe(false);
    expect(tooLong.errors.registrationNote).toBe(
      "Inschrijfinstructies mogen maximaal 300 tekens bevatten"
    );
  });
});
