import { execSync } from "node:child_process";
import { expect, test } from "@playwright/test";

const commit = process.env.EXPECT_COMMIT || process.env.GITHUB_SHA || execSync("git rev-parse HEAD").toString().trim();

// One test: a single-process browser (CHROME_PATH) closes after its first test.
test("at phone width: version stamp, new-version notice, and the typed circuit survives the reload", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  const notice = page.getByRole("button", { name: "New version: tap to reload" });

  // A live server can take a few minutes to hand out the newest build.
  await expect.poll(async () => (await (await page.request.get(`version.json?t=${Date.now()}`)).json()).commit, { timeout: 300000, intervals: [5000] }).toBe(commit);
  await page.goto("./");
  await expect(page.locator("#version")).toContainText(`Version ${commit.slice(0, 7)} · built `);
  await expect(page.locator("#version")).toContainText(/built \d{1,2} \w{3} \d{4}, \d\d:\d\d UTC/);
  // "::notice::" makes GitHub keep the line on the run page.
  console.log(`::notice title=Live page at 390 px::${page.url()} shows "${await page.locator("#version").textContent()}"`);
  await expect(notice).toHaveCount(0);

  // Pretend a newer build was published, then type something that was never saved to a file.
  await page.route("**/version.json*", (route) => route.fulfill({ json: { commit: "f".repeat(40) } }));
  await page.getByLabel("Circuit file").fill('{"my": "unsaved circuit"}');
  await page.getByText("Describe a circuit in your own words").click();
  await page.getByLabel("Your description").fill("a lamp on a battery");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(notice).toBeVisible();
  await expect(page.getByLabel("Circuit file")).toHaveValue('{"my": "unsaved circuit"}'); // nothing reloads by itself
  await page.screenshot({ path: "test-results/update-notice.png" });

  await page.evaluate(() => ((window as { beforeReload?: boolean }).beforeReload = true));
  await notice.click();
  await page.waitForFunction(() => !(window as { beforeReload?: boolean }).beforeReload);
  await expect(page.getByLabel("Circuit file")).toHaveValue('{"my": "unsaved circuit"}');
  await page.getByText("Describe a circuit in your own words").click();
  await expect(page.getByLabel("Your description")).toHaveValue("a lamp on a battery");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});
