import { describe, it, expect } from "vitest";
import { validateQuizFields } from "../../src/lib/quizValidation";

describe("Quiz Input Validation", () => {
  it("rejects overlong titles or locations", () => {
    const longTitle = "A".repeat(101);
    const valid = validateQuizFields({ title: longTitle, location: "Gent" });
    expect(valid.isValid).toBe(false);
    expect(valid.errors.title).toBeDefined();
  });

  it("rejects invalid email formats", () => {
    const invalidEmail = validateQuizFields({
      title: "Quiz",
      location: "Gent",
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
      location: "Gent",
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
      location: "Gent",
      organizerEmail: "organisatie@quiz.be",
    });
    expect(valid.isValid).toBe(true);
  });

  it("accepts valid and bare-domain registrationUrl values", () => {
    expect(
      validateQuizFields({
        title: "Quiz",
        location: "Gent",
        registrationUrl: "https://forms.gle/abc123",
      }).isValid
    ).toBe(true);

    expect(
      validateQuizFields({
        title: "Quiz",
        location: "Gent",
        registrationUrl: "forms.gle/abc123",
      }).isValid
    ).toBe(true);
  });

  it("rejects unsafe or overlong registrationUrl values", () => {
    const unsafe = validateQuizFields({
      title: "Quiz",
      location: "Gent",
      registrationUrl: "javascript:alert(1)",
    });
    expect(unsafe.isValid).toBe(false);
    expect(unsafe.errors.registrationUrl).toBeDefined();

    const overlong = validateQuizFields({
      title: "Quiz",
      location: "Gent",
      registrationUrl: `https://quiz.be/${"a".repeat(500)}`,
    });
    expect(overlong.isValid).toBe(false);
    expect(overlong.errors.registrationUrl).toBeDefined();
  });

  it("accepts registrationNote up to 300 chars and rejects > 300 chars", () => {
    expect(
      validateQuizFields({
        title: "Quiz",
        location: "Gent",
        registrationNote: "A".repeat(300),
      }).isValid
    ).toBe(true);

    const tooLong = validateQuizFields({
      title: "Quiz",
      location: "Gent",
      registrationNote: "A".repeat(301),
    });
    expect(tooLong.isValid).toBe(false);
    expect(tooLong.errors.registrationNote).toBe(
      "Inschrijfinstructies mogen maximaal 300 tekens bevatten"
    );
  });
});
