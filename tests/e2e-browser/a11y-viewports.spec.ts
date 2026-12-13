import { test, expect, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { seedMultiQuizE2eState, disconnectE2eDb } from "./helpers/e2eDb";
import { loginWithPin } from "./helpers/authFlow";

const VIEWPORTS = [
  { name: "mobile-portrait", width: 390, height: 844 },
  { name: "mobile-landscape", width: 844, height: 390 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1280, height: 800 },
] as const;

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

const AUTHENTICATED_ROUTE_PATTERNS = [
  "/quizzes",
  "/quizzes/[id]",
  "/quizzes/new",
  "/quizzes/[id]/edit",
  "/admin",
  "/admin/members",
  "/admin/feedback",
  "/admin/settings",
] as const;

async function assertViewportOverflowAndAxe(
  page: Page,
  route: string,
  viewport: (typeof VIEWPORTS)[number]
): Promise<void> {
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

async function requireBoundingBox(locator: Locator, label: string) {
  const box = await locator.boundingBox();
  if (!box) {
    throw new Error(`Expected bounding box for ${label}`);
  }
  return box;
}

test.describe("WCAG 2.0/2.1 A/AA, horizontal overflow & layout geometry across 4 viewports", () => {
  let quizId = "";

  test.beforeAll(async () => {
    const seeded = await seedMultiQuizE2eState();
    quizId = seeded.quizId;
  });

  test.afterAll(async () => {
    await disconnectE2eDb();
  });

  test("/auth/login has zero WCAG violations and zero horizontal overflow across all 4 viewports", async ({
    page,
  }) => {
    for (const viewport of VIEWPORTS) {
      await assertViewportOverflowAndAxe(page, "/auth/login", viewport);
    }
  });

  for (const routePattern of AUTHENTICATED_ROUTE_PATTERNS) {
    test(`authenticated route ${routePattern} has zero WCAG violations and zero overflow across all 4 viewports`, async ({
      page,
    }) => {
      await loginWithPin(page, "Marc", "1234");
      const route = routePattern.replace("[id]", quizId);

      for (const viewport of VIEWPORTS) {
        await assertViewportOverflowAndAxe(page, route, viewport);
      }
    });
  }

  test("dashboard /quizzes renders chronological Z-pattern columns across mobile, tablet, and desktop", async ({
    page,
  }) => {
    await loginWithPin(page, "Marc", "1234");
    await page.goto("/quizzes", { waitUntil: "networkidle" });

    const cards = page.locator('a[href^="/quizzes/"]:has(h3)');
    await expect(cards).toHaveCount(4);

    await expect(cards.nth(0).locator("h3")).toHaveText("E2E Café Quiz");
    await expect(cards.nth(1).locator("h3")).toHaveText("E2E Zondag Quiz");
    await expect(cards.nth(2).locator("h3")).toHaveText("E2E Kwisavond");
    await expect(cards.nth(3).locator("h3")).toHaveText("E2E Finale Quiz");

    // 390x844 (mobile-portrait): 1 column stacked vertically
    await page.setViewportSize({ width: 390, height: 844 });
    const m0 = await requireBoundingBox(cards.nth(0), "mobile card 0");
    const m1 = await requireBoundingBox(cards.nth(1), "mobile card 1");
    const m2 = await requireBoundingBox(cards.nth(2), "mobile card 2");
    const m3 = await requireBoundingBox(cards.nth(3), "mobile card 3");

    expect(m1.y).toBeGreaterThanOrEqual(m0.y + m0.height);
    expect(m2.y).toBeGreaterThanOrEqual(m1.y + m1.height);
    expect(m3.y).toBeGreaterThanOrEqual(m2.y + m2.height);
    expect(Math.abs(m1.x - m0.x)).toBeLessThan(4);
    expect(Math.abs(m2.x - m0.x)).toBeLessThan(4);
    expect(Math.abs(m3.x - m0.x)).toBeLessThan(4);

    // 768x1024 (tablet): 2 columns (cards 0 & 1 on row 1, cards 2 & 3 on row 2)
    await page.setViewportSize({ width: 768, height: 1024 });
    const t0 = await requireBoundingBox(cards.nth(0), "tablet card 0");
    const t1 = await requireBoundingBox(cards.nth(1), "tablet card 1");
    const t2 = await requireBoundingBox(cards.nth(2), "tablet card 2");
    const t3 = await requireBoundingBox(cards.nth(3), "tablet card 3");

    expect(Math.abs(t1.y - t0.y)).toBeLessThan(4);
    expect(t1.x).toBeGreaterThanOrEqual(t0.x + t0.width);
    expect(t2.y).toBeGreaterThanOrEqual(t0.y + t0.height);
    expect(Math.abs(t2.x - t0.x)).toBeLessThan(4);
    expect(Math.abs(t3.y - t2.y)).toBeLessThan(4);
    expect(t3.x).toBeGreaterThanOrEqual(t2.x + t2.width);
    expect(Math.abs(t3.x - t1.x)).toBeLessThan(4);

    // 1280x800 (desktop): 3 columns (cards 0, 1, 2 on row 1, card 3 on row 2)
    await page.setViewportSize({ width: 1280, height: 800 });
    const d0 = await requireBoundingBox(cards.nth(0), "desktop card 0");
    const d1 = await requireBoundingBox(cards.nth(1), "desktop card 1");
    const d2 = await requireBoundingBox(cards.nth(2), "desktop card 2");
    const d3 = await requireBoundingBox(cards.nth(3), "desktop card 3");

    expect(d1.x).toBeGreaterThanOrEqual(d0.x + d0.width);
    expect(d2.x).toBeGreaterThanOrEqual(d1.x + d1.width);
    expect(Math.abs(d1.y - d0.y)).toBeLessThan(4);
    expect(Math.abs(d2.y - d0.y)).toBeLessThan(4);
    expect(d3.y).toBeGreaterThanOrEqual(d0.y + d0.height);
    expect(Math.abs(d3.x - d0.x)).toBeLessThan(4);
  });

  test("quiz detail /quizzes/[id] preserves portrait order at 390x844 and split-view at 768x1024 & 1280x800", async ({
    page,
  }) => {
    await loginWithPin(page, "Marc", "1234");
    await page.goto(`/quizzes/${quizId}`, { waitUntil: "networkidle" });

    const metaCard = page
      .locator("div.rounded-2xl")
      .filter({ has: page.getByText("Gent", { exact: true }) })
      .first();
    const lineupCard = page
      .locator("div.rounded-2xl")
      .filter({ has: page.getByRole("heading", { name: "Opstelling" }) })
      .first();
    const actionCard = page
      .locator("div.rounded-2xl")
      .filter({ has: page.getByRole("heading", { name: "Ploeg Inschrijving" }) })
      .first();

    // 390x844 (mobile-portrait): Meta -> Lineup -> ActionToolbar
    await page.setViewportSize({ width: 390, height: 844 });
    const pMeta = await requireBoundingBox(metaCard, "portrait metaCard");
    const pLineup = await requireBoundingBox(lineupCard, "portrait lineupCard");
    const pAction = await requireBoundingBox(actionCard, "portrait actionCard");

    expect(pLineup.y).toBeGreaterThanOrEqual(pMeta.y + pMeta.height);
    expect(pAction.y).toBeGreaterThanOrEqual(pLineup.y + pLineup.height);

    // 768x1024 (tablet) & 1280x800 (desktop): side-by-side split view (lineup right of meta, action under meta)
    for (const vp of [
      { width: 768, height: 1024, label: "tablet" },
      { width: 1280, height: 800, label: "desktop" },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const sMeta = await requireBoundingBox(metaCard, `${vp.label} metaCard`);
      const sLineup = await requireBoundingBox(lineupCard, `${vp.label} lineupCard`);
      const sAction = await requireBoundingBox(actionCard, `${vp.label} actionCard`);
      expect(sLineup.x).toBeGreaterThanOrEqual(sMeta.x + sMeta.width);
      expect(Math.abs(sAction.x - sMeta.x)).toBeLessThan(4);
      expect(sAction.y).toBeGreaterThanOrEqual(sMeta.y + sMeta.height);
    }
  });
});
