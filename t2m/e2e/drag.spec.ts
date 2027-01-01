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
test("at phone width: drag a part by finger and mouse, drag the view, get refused, reset", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("./");
  await page.getByRole("button", { name: "amplifier" }).click();
  const text = await page.getByLabel("Circuit file").inputValue();
  await page.locator("#run").click();
  const drawing = page.locator(".drawing"), image = page.getByAltText("Schematic");
  const reset = page.getByRole("button", { name: "Reset to automatic" });
  await expect(page.locator("#goals")).toContainText("PASS", { timeout: 60000 });
  await page.getByRole("button", { name: "Fit", exact: true }).click();
  await expect(reset).toBeDisabled();
  const svg = () => image.evaluate(async (i: HTMLImageElement) => (await fetch(i.src)).text());
  // The middle of a part, halfway between its first two pins, in drawing units.
  const middle = async (ref: string) => {
    const pins = [...(await svg()).matchAll(new RegExp(`data-pin="${ref}\\.[^"]*" data-at="(\\S+) (\\S+)"`, "g"))].map((m) => ({ x: +m[1]!, y: +m[2]! }));
    return { x: (pins[0]!.x + pins[1]!.x) / 2, y: (pins[0]!.y + pins[1]!.y) / 2 };
  };
  const scale = async () => (await image.boundingBox())!.width / (await image.evaluate((i: HTMLImageElement) => i.naturalWidth));
  const screen = async (p: P) => { const b = (await image.boundingBox())!, s = await scale(); return { x: b.x + (p.x + 22) * s, y: b.y + (p.y + 22) * s }; };
  // Drags a part by a distance in drawing units and waits for the redraw.
  const drag = async (ref: string, dx: number, dy: number, mouse = false) => {
    await drawing.scrollIntoViewIfNeeded();
    const from = await screen(await middle(ref)), s = await scale(), to = { x: from.x + dx * s, y: from.y + dy * s };
    if (mouse) {
      // Let go somewhere other than the last movement seen, as a quick flick does on a busy phone:
      // the part belongs where it was released.
      const cdp = await page.context().newCDPSession(page);
      const send = (type: "mouseMoved" | "mousePressed" | "mouseReleased", share: number, buttons: number) =>
        cdp.send("Input.dispatchMouseEvent", { type, x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share, button: "left", buttons, clickCount: 1 });
      await send("mouseMoved", 0, 0);
      await send("mousePressed", 0, 1);
      await send("mouseMoved", 2, 1);
      await send("mouseReleased", 1, 0);
    } else await finger(page, from, to);
  };

  const first = await svg(), r5 = await middle("R5"), r3 = await middle("R3"), corner = (await image.boundingBox())!;
  await drag("R5", 100, 0);
  await expect.poll(async () => (await middle("R5")).x, { timeout: 60000 }).toBeCloseTo(r5.x + 100, -1);
  expect(await middle("R3")).toEqual(r3);
  expect(Math.abs((await image.boundingBox())!.x - corner.x)).toBeLessThan(2); // the view stayed put
  // It was on Fit, so it still is: nothing is cut off, the moved part included.
  await expect.poll(async () => { const i = (await image.boundingBox())!, d = (await drawing.boundingBox())!; return i.x >= d.x - 1 && i.x + i.width <= d.x + d.width + 1; }).toBe(true);
  await expect(reset).toBeEnabled();
  await page.screenshot({ path: "test-results/drag-moved.png" });

  await drag("R5", 0, 40, true); // and with the mouse
  await expect.poll(async () => (await middle("R5")).y, { timeout: 60000 }).toBeCloseTo(r5.y + 40, -1);

  // Dropped on another part: it goes back, and the reason is shown.
  const good = await svg();
  const [r1, r2] = [await middle("R1"), await middle("R2")];
  await drag("R2", r1.x - r2.x, r1.y - r2.y);
  await expect(page.locator("#refused")).toContainText("Not moved", { timeout: 60000 });
  await expect(page.locator("#refused li").first()).toContainText(/R1|R2/);
  await expect(page.locator("#refused")).toBeInViewport({ ratio: 1 }); // seen without scrolling
  expect(await svg()).toBe(good);
  await page.screenshot({ path: "test-results/drag-refused.png" });

  await reset.click();
  await expect.poll(svg, { timeout: 60000 }).toBe(first);
  await expect(reset).toBeDisabled();

  // Dragging empty space moves the view, not a part.
  await page.getByRole("button", { name: "Zoom in" }).click();
  await drawing.scrollIntoViewIfNeeded();
  const before = (await image.boundingBox())!, box = (await drawing.boundingBox())!;
  const empty = await screen({ x: 300, y: 70 });
  await finger(page, { x: Math.max(empty.x, box.x + 10), y: Math.max(empty.y, box.y + 5) }, { x: Math.max(empty.x, box.x + 10) + 60, y: Math.max(empty.y, box.y + 5) });
  await expect.poll(async () => (await image.boundingBox())!.x).toBeGreaterThan(before.x + 20);
  expect(await svg()).toBe(first);

  expect(await page.getByLabel("Circuit file").inputValue()).toBe(text);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  expect(errors).toEqual([]);
  console.log(`::notice title=Drag at 390 px::${page.url()} passed: finger drag, mouse drag, refused drop, reset, view drag; circuit text unchanged`);
});
