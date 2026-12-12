import { test, expect } from "@playwright/test";
import { seedE2eState, disconnectE2eDb } from "./helpers/e2eDb";
import { loginWithPin } from "./helpers/authFlow";

test.describe("/quizzes/[id] RSVP toggle & EditQuizDialog persistence", () => {
  let seededQuizTitle = "";

  test.beforeEach(async () => {
    const seeded = await seedE2eState();
    seededQuizTitle = seeded.quizTitle;
  });

  test.afterAll(async () => {
    await disconnectE2eDb();
  });

  test("toggling RSVP and editing quiz title persist across full page reloads", async ({
    page,
  }) => {
    await loginWithPin(page, "Marc", "1234");
    await page.getByRole("link", { name: seededQuizTitle }).click();
    await page.waitForURL(/\/quizzes\/.+/);

    await page.getByRole("button", { name: "Ik doe mee" }).click();
    await expect(page.getByText("In de ploeg")).toBeVisible();
    await page.reload();
    await expect(page.getByText("In de ploeg")).toBeVisible();

    await page.getByRole("button", { name: "Kan niet" }).click();
    await expect(page.getByText("Afgemeld", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText("Afgemeld", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Bewerken" }).click();
    const dialogHeading = page.getByRole("heading", { name: "Quizgegevens bewerken" });
    await expect(dialogHeading).toBeVisible();

    await page.locator("#quiz-title-input").fill("E2E Bijgewerkte Quiz");
    await page.getByRole("button", { name: "Opslaan" }).click();
    await expect(dialogHeading).toBeHidden();

    await page.reload();
    await expect(page.getByRole("heading", { name: "E2E Bijgewerkte Quiz" })).toBeVisible();
  });
});
