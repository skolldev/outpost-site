/**
 * Capture product screenshots from a running Outpost installation.
 *
 * Prerequisites - the compose stack must be up and seeded:
 *
 *   cd ../outpost
 *   docker compose up -d db outpost ui
 *   # → UI at http://localhost:8088  ·  admin@local / change-me
 *
 * Then:  pnpm capture
 *
 * Uses the compose UI (production build) rather than `ng serve`, so no
 * dev-server artifacts end up in the frames. The app has no theme toggle, so
 * dark mode is injected by adding the `dark` class to <html> - the same hook
 * the product's own stylesheet keys off.
 */
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "src/assets/screens");

const BASE = process.env.OUTPOST_URL ?? "http://localhost:8088";
const EMAIL = process.env.OUTPOST_EMAIL ?? "admin@local";
const PASSWORD = process.env.OUTPOST_PASSWORD ?? "change-me";

/**
 * Entities picked for visual quality - see the plan's shot list.
 *
 * Issue 3 is the Angular one, and it is the only issue whose events are
 * actually `symbolication_status = 'symbolicated'`: its frames resolve back to
 * `src/app/pages/scenario-panel.component.ts` with real function names and
 * context lines, via the Debug IDs in the linked Artifact Bundle. The Java
 * issue (7) has more events but no symbolication story to tell.
 *
 * The trace is a checkout flow: 4 transactions across 2 projects, 15 spans,
 * 10 of them database calls, and - unlike most browser-rooted traces here -
 * no `Zone:*` instrumentation noise from the Angular SDK.
 */
const ISSUE_ID = process.env.OUTPOST_ISSUE_ID ?? "3";
const TRACE_ID =
  process.env.OUTPOST_TRACE_ID ?? "9acae4789c434beaa2eef782ddfcbaf2";

/**
 * `after` runs once the page has settled, for state the URL can't express.
 * Heights are per-shot: a 5-row table in a 1000px frame is mostly empty space.
 */
const SHOTS = [
  {
    name: "issues",
    path: "/issues",
    wait: "text=Inventory sync race",
    height: 620,
  },
  {
    name: "issue-detail",
    path: `/issues/${ISSUE_ID}`,
    wait: "text=Stacktrace",
    // "Show vendor frames" defaults to ON, which buries the four in_app
    // frames under a dozen Angular and Sentry internals. Unchecking it is a
    // real UI state and shows what the feature is for.
    async after(page) {
      const vendor = page.getByRole("checkbox", { name: "Show vendor frames" });
      if (await vendor.isChecked()) await vendor.click();
      await page.waitForTimeout(400);
    },
    height: 900,
  },
  { name: "logs", path: "/logs", wait: "table tbody tr" },
  // The waterfall is a div grid, not a table - wait for a real span row.
  {
    name: "trace-detail",
    path: `/traces/${TRACE_ID}`,
    wait: "text=Hide resource spans",
    height: 760,
  },
  {
    name: "releases",
    path: "/releases",
    // Releases is page-local: it renders an empty state until a project is
    // picked in its own selector, and the choice is not in the URL. The
    // spartan select is a button[role=combobox] with items in a CDK portal.
    //
    // Projects come back ordered by slug, so shop-backend is first - but it
    // has no Artifact Bundle. Pick Shop Frontend by name, then expand its
    // release row to reveal the Debug ID / stored-size table that section 6
    // of the page is about.
    async after(page) {
      // Two comboboxes on this page: the global time range, then the
      // page-local project selector. Take the last one.
      await page.locator("button[role=combobox]").last().click();
      await page.waitForTimeout(600);
      await page
        .locator("hlm-select-item, [role=option]")
        .filter({ hasText: "Shop Frontend" })
        .first()
        .click();
      await page.waitForTimeout(1800);
      await page
        .locator("tbody tr", { hasText: "shop-frontend@" })
        .first()
        .click();
      await page.waitForTimeout(900);
    },
    height: 620,
  },
  { name: "uptime", path: "/uptime", wait: "main", height: 620 },
  {
    name: "notification-channels",
    path: "/settings/notification-channels",
    wait: "main",
    height: 700,
  },
];

/** Let sparklines, waterfall bars and SSE-driven rows settle before capturing. */
async function settle(page, wait) {
  await page.waitForLoadState("networkidle").catch(() => {});
  if (wait) {
    await page.waitForSelector(wait, { timeout: 15_000 }).catch(() => {
      console.warn(`  ! selector never appeared: ${wait}`);
    });
  }
  await page.waitForTimeout(1200);
}

const run = async () => {
  await mkdir(OUT, { recursive: true });

  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1600, height: 1000 },
    deviceScaleFactor: 2,
    colorScheme: "light",
    // Freeze animations so repeat runs produce identical frames.
    reducedMotion: "reduce",
  });
  const page = await context.newPage();

  // ---- Sign in once; the session cookie carries across every navigation. ----
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.fill("input[type=email]", EMAIL);
  await page.fill("input[type=password]", PASSWORD);
  await Promise.all([
    page.waitForURL((u) => !u.pathname.endsWith("/login"), { timeout: 20_000 }),
    page.click("button[type=submit]"),
  ]);
  console.log("signed in");

  for (const shot of SHOTS) {
    for (const theme of ["light", "dark"]) {
      // Per-shot height keeps short tables from sitting in a sea of empty canvas.
      await page.setViewportSize({ width: 1600, height: shot.height ?? 1000 });
      await page.goto(`${BASE}${shot.path}`, { waitUntil: "domcontentloaded" });

      // No toggle exists in the app - drive the stylesheet's own `dark` hook.
      await page.evaluate((t) => {
        document.documentElement.classList.toggle("dark", t === "dark");
      }, theme);
      await page.emulateMedia({ colorScheme: theme });

      await settle(page, shot.wait);
      if (shot.after) await shot.after(page);

      const file = join(OUT, `${shot.name}-${theme}.png`);
      await page.screenshot({ path: file });
      console.log(`  ✓ ${shot.name}-${theme}.png`);
    }
  }

  await browser.close();
  console.log(`\ndone → ${OUT}`);
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
