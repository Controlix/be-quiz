import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { seedMultiQuizE2eState, disconnectE2eDb } from "./helpers/e2eDb";
import { loginWithPin } from "./helpers/authFlow";

const GUEST_VIEWPORTS = [
  { name: "mobile-portrait", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 800 },
] as const;

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function assertNoOverflowAndNoAxeViolations(
  page: Page,
  routeLabel: string,
  viewport: (typeof GUEST_VIEWPORTS)[number]
): Promise<void> {
  await page.setViewportSize({ width: viewport.width, height: viewport.height });

  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    overflow.scrollWidth,
    `Horizontal overflow on ${routeLabel} at ${viewport.name} (${viewport.width}x${viewport.height})`
  ).toBeLessThanOrEqual(overflow.innerWidth);

  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  expect(
    results.violations,
    `Axe violations on ${routeLabel} at ${viewport.name}: ${JSON.stringify(results.violations, null, 2)}`
  ).toEqual([]);
}

test.describe("Read-only GUEST mode E2E & WCAG accessibility (#C.7)", () => {
  let quizId = "";
  let quizTitle = "";

  test.beforeEach(async () => {
    const seeded = await seedMultiQuizE2eState();
    quizId = seeded.quizId;
    quizTitle = seeded.quizTitle;
  });

  test.afterAll(async () => {
    await disconnectE2eDb();
  });

  test("GUEST sees disabled UI, passes Axe/overflow on /quizzes and /quizzes/[id], and is blocked on write/admin routes", async ({
    page,
  }) => {
    await loginWithPin(page, "Gast", "4321");

    // 1. /quizzes dashboard: banner, disabled Nieuwe Quiz, absent Beheer link, Axe + overflow
    await expect(page.getByText("Gastmodus (alleen-lezen)")).toBeVisible();
    await expect(page.getByRole("button", { name: "Nieuwe Quiz" })).toBeDisabled();
    await expect(page.getByRole("link", { name: "Beheer" })).toHaveCount(0);

    for (const viewport of GUEST_VIEWPORTS) {
      await assertNoOverflowAndNoAxeViolations(page, "/quizzes", viewport);
    }

    // 2. /quizzes/[id]: banner, disabled RSVP/guest/edit controls, Axe + overflow
    await page.getByRole("link", { name: quizTitle }).click();
    await page.waitForURL(new RegExp(`/quizzes/${quizId}$`));

    await expect(page.getByText("Gastmodus (alleen-lezen)")).toBeVisible();
    await expect(page.getByRole("button", { name: "Ik doe mee" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Kan niet" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "+ Gast toevoegen" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Bewerken" })).toBeDisabled();

    for (const viewport of GUEST_VIEWPORTS) {
      await assertNoOverflowAndNoAxeViolations(page, `/quizzes/${quizId}`, viewport);
    }

    // 3. /quizzes/new: read-only notice card (no form submit)
    await page.goto("/quizzes/new", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Alleen-lezen gastmodus" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Terug naar overzicht" })).toBeVisible();
    await expect(page.locator("form")).toHaveCount(0);

    // 4. /quizzes/[id]/edit: redirects back to /quizzes/[id]
    await page.goto(`/quizzes/${quizId}/edit`, { waitUntil: "networkidle" });
    await expect(page).toHaveURL(new RegExp(`/quizzes/${quizId}$`));

    // 5. /admin: renders AdminUnauthorizedDialog
    await page.goto("/admin", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Toegang Gewijzigd" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Naar Quizzen" })).toBeVisible();
  });
});
