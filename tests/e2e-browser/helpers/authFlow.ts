import type { Page } from "@playwright/test";

export async function loginWithPin(page: Page, memberName: string, pin: string): Promise<void> {
  await page.goto("/auth/login");
  await page.getByRole("button", { name: memberName }).click();
  await page.locator('input[type="password"]').fill(pin);
  await page.getByRole("button", { name: "Aanmelden", exact: true }).click();
  await page.waitForURL(/\/quizzes/);
}
