import { expect, test, type Page } from "@playwright/test";

test.use({ hasTouch: true, viewport: { width: 390, height: 740 } });

// Real touch events, as a phone's browser would get them.
async function touch(page: Page, frames: { x: number; y: number }[][]) {
  const cdp = await page.context().newCDPSession(page);
  for (const [i, points] of frames.entries())
    await cdp.send("Input.dispatchTouchEvent", { type: i ? "touchMove" : "touchStart", touchPoints: points.map((p, id) => ({ ...p, id })) });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

// One test: a single-process browser (CHROME_PATH) closes after its first test.
test("at phone width: tap parts and wires, pinch, drag, wheel, Fit, and tap problems", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("./");
  await page.getByRole("button", { name: "divider" }).click();
  await page.locator("#run").click();
  const drawing = page.locator(".drawing"), image = page.getByAltText("Schematic"), picked = page.locator("#picked");
  await expect(page.locator("#goals")).toContainText("PASS", { timeout: 60000 });
  const wide = async () => (await image.boundingBox())!.width;
  // Where a point of the drawing's own coordinates is on the screen.
  const screen = async (x: number, y: number) => {
    const b = (await image.boundingBox())!, scale = b.width / (await image.evaluate((i: HTMLImageElement) => i.naturalWidth));
    return { x: b.x + (x + 22) * scale, y: b.y + (y + 22) * scale };
  };
  const svg = await image.evaluate(async (i: HTMLImageElement) => (await fetch(i.src)).text());
  const pin = (key: string) => { const m = new RegExp(`data-pin="${key.replace(".", "\\.")}" data-at="(\\S+) (\\S+)"`).exec(svg)!; return [+m[1]!, +m[2]!] as const; };
  const tapAt = async (x: number, y: number) => { await drawing.scrollIntoViewIfNeeded(); const p = await screen(x, y); await page.touchscreen.tap(p.x, p.y); };

  await page.getByRole("button", { name: "Fit", exact: true }).click();
  const [ax, ay] = pin("R1.1"), [bx] = pin("R1.2");
  await tapAt((ax + bx) / 2, ay);
  await expect(picked).toContainText("R1 · resistor · 1 kΩ");
  await expect(picked).toContainText("pin 2: OUT");
  await expect(page.locator(".marks rect")).toHaveCount(1);
  const [ox, oy] = pin("R1.2");
  await tapAt(ox + 25, oy);
  await expect(picked).toContainText("Net OUT joins R1.2, R2.1");
  expect(await page.locator(".marks line").count()).toBeGreaterThan(0);
  await page.screenshot({ path: "test-results/tap-net.png" });

  const b = (await drawing.boundingBox())!, cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  const fitted = await wide();
  await touch(page, [40, 60, 90, 120].map((d) => [{ x: cx - d, y: cy }, { x: cx + d, y: cy }]));
  await expect.poll(wide).toBeGreaterThan(fitted * 1.5);
  const before = (await image.boundingBox())!;
  await touch(page, [0, 20, 40, 60].map((d) => [{ x: cx - d, y: cy }]));
  await expect.poll(async () => (await image.boundingBox())!.x).toBeLessThan(before.x - 30);
  await expect(picked).toContainText("Net OUT"); // dragging and pinching are not taps
  const zoomed = await wide();
  await page.mouse.move(cx, cy);
  await page.mouse.wheel(0, 300);
  await expect.poll(wide).toBeLessThan(zoomed);
  await page.getByRole("button", { name: "Fit", exact: true }).click();
  await expect.poll(wide).toBeLessThanOrEqual(b.width + 1);

  // A goal in the list zooms to its net.
  await page.locator("#goals button").first().click();
  await expect.poll(wide).toBeGreaterThan(b.width);
  await expect(picked).toContainText("Net OUT");
  await expect(drawing).toBeInViewport();

  // A warning on a part zooms to the part.
  const box = page.getByLabel("Circuit file"), text = await box.inputValue();
  await box.fill(text.replace('"value": "2k"', '"value": "UNKNOWN"'));
  await page.locator("#run").click();
  await page.locator("#findings button").filter({ hasText: "R2" }).first().click({ timeout: 60000 });
  await expect(picked).toContainText("R2 · resistor · UNKNOWN");

  // A problem that blocks the drawing selects its place in the text.
  await box.fill(text.replace('"R1.2", "R2.1"', '"R1.9", "R2.1"'));
  await page.locator("#run").click();
  await page.locator("#findings button").filter({ hasText: "R1.9" }).click();
  expect(await box.evaluate((t: HTMLTextAreaElement) => t.value.slice(t.selectionStart, t.selectionEnd))).toBe('"R1.9"');
  expect(await box.inputValue()).toContain('"R1.9"');
  await page.screenshot({ path: "test-results/tap-error.png" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  expect(errors).toEqual([]);
  console.log(`::notice title=Tap and zoom at 390 px::${page.url()} passed: part tap, wire tap, pinch, drag, wheel, Fit, tap a goal, a warning and an error`);
});
