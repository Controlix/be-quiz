import { test, expect } from "@playwright/test";
import { seedE2eState, disconnectE2eDb } from "./helpers/e2eDb";
import { loginWithPin } from "./helpers/authFlow";

test.describe("Auth routing, PIN login & /admin role guard", () => {
  test.beforeEach(async () => {
    await seedE2eState();
  });

  test.afterAll(async () => {
    await disconnectE2eDb();
  });

  test("unauthenticated visit to /quizzes redirects to /auth/login over plain HTTP", async ({
    page,
  }) => {
    await page.goto("/quizzes");
    await expect(page).toHaveURL(/\/auth\/login/);
    expect(new URL(page.url()).protocol).toBe("http:");
  });

  test("regular USER can view /quizzes but sees AdminUnauthorizedDialog on /admin", async ({
    page,
  }) => {
    await loginWithPin(page, "Sarah", "5678");
    await expect(page.getByText("E2E Café Quiz")).toBeVisible();

    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Toegang Gewijzigd" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Naar Quizzen" })).toBeVisible();
  });

  test("ADMIN can access /admin cleanly in a fresh browser context", async ({ page }) => {
    await loginWithPin(page, "Marc", "1234");
    await expect(page.getByText("E2E Café Quiz")).toBeVisible();

    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Beheer & Instellingen" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Toegang Gewijzigd" })).toBeHidden();
  });
});
