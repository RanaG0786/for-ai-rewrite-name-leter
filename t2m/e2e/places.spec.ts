import { expect, test, type Page } from "@playwright/test";

test.use({ hasTouch: true, viewport: { width: 390, height: 740 } });

type P = { x: number; y: number };
async function finger(page: Page, from: P, to: P) {
  const cdp = await page.context().newCDPSession(page);
  const at = (i: number) => [{ x: from.x + ((to.x - from.x) * i) / 5, y: from.y + ((to.y - from.y) * i) / 5, id: 0 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0) });
  for (let i = 1; i <= 5; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(i) });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

// One test: a single-process browser (CHROME_PATH) closes after its first test.
test("at phone width: rotate, undo, redo, and places that survive redraw, reload, new version and edits", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("./");
  const box = page.getByLabel("Circuit file"), drawing = page.locator(".drawing"), image = page.getByAltText("Schematic");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const svg = () => image.evaluate(async (i: HTMLImageElement) => (await fetch(i.src)).text());
  const draw = async () => {
    await page.locator("#run").click();
    await expect(page.locator("#goals")).toContainText("PASS", { timeout: 60000 });
    await button("Fit").click();
  };
  const pins = async (ref: string) => [...(await svg()).matchAll(new RegExp(`data-pin="${ref}\\.[^"]*" data-at="(\\S+) (\\S+)"`, "g"))].map((m) => ({ x: +m[1]!, y: +m[2]! }));
  const flat = async (ref: string) => { const [a, b] = await pins(ref); return a!.y === b!.y; };
  const screen = async (ref: string) => {
    await drawing.scrollIntoViewIfNeeded();
    const [a, b] = await pins(ref), i = (await image.boundingBox())!, s = i.width / (await image.evaluate((e: HTMLImageElement) => e.naturalWidth));
    return { x: i.x + ((a!.x + b!.x) / 2 + 22) * s, y: i.y + ((a!.y + b!.y) / 2 + 22) * s, s };
  };
  const settled = () => expect(page.getByRole("status").filter({ hasText: "Updating" })).toHaveCount(0, { timeout: 60000 });

  await button("amplifier").click();
  await draw();
  const first = await svg(), text = await box.inputValue();
  await expect(button("Undo")).toBeDisabled();

  const r5 = await screen("R5");
  await page.touchscreen.tap(r5.x, r5.y);
  const rotate = button("Rotate R5");
  await expect(rotate).toBeInViewport({ ratio: 1 });
  await rotate.click();
  await expect.poll(() => flat("R5"), { timeout: 60000 }).toBe(true);
  await settled();
  const turned = await svg();
  await button("Undo").click();
  await expect.poll(svg, { timeout: 60000 }).toBe(first);
  await button("Redo").click();
  await expect.poll(svg, { timeout: 60000 }).toBe(turned);
  await settled();

  const from = await screen("R5");
  await finger(page, from, { x: from.x, y: from.y + 60 * from.s });
  await expect.poll(svg, { timeout: 60000 }).not.toBe(turned);
  await settled();
  const placed = await svg();

  await draw(); // Check and draw again
  expect(await svg()).toBe(placed);
  await page.reload();
  await draw();
  expect(await svg()).toBe(placed);
  // "New version": tap to reload.
  await page.route("**/version.json*", (route) => route.fulfill({ json: { commit: "f".repeat(40) } }));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.evaluate(() => ((window as { old?: boolean }).old = true));
  await button("New version: tap to reload").click();
  await page.waitForFunction(() => !(window as { old?: boolean }).old);
  await page.unroute("**/version.json*");
  await page.reload();
  await draw();
  expect(await svg()).toBe(placed);
  await page.screenshot({ path: "test-results/places-kept.png" });

  // Edit the circuit: a value change keeps the places.
  const where = await pins("R5");
  await box.fill(text.replace(/100k/, "82k"));
  await draw();
  expect(await pins("R5")).toEqual(where);

  await button("Reset to automatic").click();
  await expect.poll(() => flat("R5"), { timeout: 60000 }).toBe(false);
  await settled();
  await button("Undo").click(); // reset can be undone
  await expect.poll(() => pins("R5"), { timeout: 60000 }).toEqual(where);
  await settled();

  // Saved places that cannot be wired any more: the reason, the automatic drawing, and a way out.
  await page.evaluate(() => {
    const all = JSON.parse(localStorage.getItem("t2m-places")!);
    all["Common emitter amplifier"] = [{ ref: "R2", type: "resistor", x: 0, y: 0 }, { ref: "R1", type: "resistor", x: 0, y: 0 }];
    localStorage.setItem("t2m-places", JSON.stringify(all));
  });
  await draw();
  await expect(page.locator("#stuck")).toContainText("R1 and R2 are on top of each other");
  await expect(page.locator("#stuck")).toBeInViewport({ ratio: 0.5 });
  await page.screenshot({ path: "test-results/places-stuck.png" });
  await page.locator("#stuck").getByRole("button", { name: "Reset saved places" }).click();
  await expect(page.locator("#stuck")).toHaveCount(0, { timeout: 60000 });

  expect(await box.inputValue()).toBe(text.replace(/100k/, "82k"));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  expect(errors).toEqual([]);
  console.log(`::notice title=Places at 390 px::${page.url()} passed: rotate, undo, redo, places kept after Check and draw, reload, New version and an edit; reset; stuck places reported`);
});
