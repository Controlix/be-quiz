import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { seedE2eState, disconnectE2eDb } from "./helpers/e2eDb";
import { loginWithPin } from "./helpers/authFlow";

const VIEWPORTS = [
  { name: "mobile-portrait", width: 390, height: 844 },
  { name: "mobile-landscape", width: 844, height: 390 },
  { name: "tablet", width: 768, height: 1024 },
] as const;

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

test.describe("WCAG 2.0/2.1 A/AA & horizontal overflow across viewports", () => {
  let quizId = "";

  test.beforeAll(async () => {
    const seeded = await seedE2eState();
    quizId = seeded.quizId;
  });

  test.afterAll(async () => {
    await disconnectE2eDb();
  });

  test("/auth/login has zero WCAG violations and zero horizontal overflow across all 3 viewports", async ({
    page,
  }) => {
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto("/auth/login", { waitUntil: "networkidle" });

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        overflow.scrollWidth,
        `Horizontal overflow on /auth/login at ${viewport.name} (${viewport.width}x${viewport.height})`
      ).toBeLessThanOrEqual(overflow.innerWidth);

      const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
      expect(
        results.violations,
        `Axe violations on /auth/login at ${viewport.name}: ${JSON.stringify(results.violations, null, 2)}`
      ).toEqual([]);
    }
  });

  test("authenticated routes (/quizzes, /quizzes/[id], /admin) have zero WCAG violations and zero overflow across all 3 viewports", async ({
    page,
  }) => {
    await loginWithPin(page, "Marc", "1234");
    const routes = ["/quizzes", `/quizzes/${quizId}`, "/admin"];

    for (const route of routes) {
      for (const viewport of VIEWPORTS) {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.goto(route, { waitUntil: "networkidle" });

        const overflow = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        expect(
          overflow.scrollWidth,
          `Horizontal overflow on ${route} at ${viewport.name} (${viewport.width}x${viewport.height})`
        ).toBeLessThanOrEqual(overflow.innerWidth);

        const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
        expect(
          results.violations,
          `Axe violations on ${route} at ${viewport.name}: ${JSON.stringify(results.violations, null, 2)}`
        ).toEqual([]);
      }
    }
  });
});
