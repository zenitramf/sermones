import { expect, test, type Page } from "@playwright/test";

const rows = (page: Page) => page.locator("#sermons tbody tr:visible");
const dates = (page: Page) => rows(page).evaluateAll((all) => all.map((r) => (r as HTMLElement).dataset.date!));
const seconds = async (page: Page) => {
  const [m, s] = (await page.locator("#timer").innerText()).split(":").map(Number);
  return m * 60 + s;
};
const noSidewaysScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test("the main button opens the next sermon", async ({ page }) => {
  await page.goto("/");
  const all = (await dates(page)).sort();
  await page.clock.setFixedTime(new Date(`${all[1]}T20:00:00-08:00`)); // that evening it's still today's sermon
  await page.reload();
  await expect(page.locator("#nextLabel")).toHaveText("Next sermon");
  await page.locator("#next").click();
  await expect(page).toHaveURL(new RegExp(`/${all[1]}\\.html$`));
});

test("without a sermon to come, the button opens the latest one", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2099-01-01T12:00:00Z"));
  await page.goto("/");
  await expect(page.locator("#nextLabel")).toHaveText("Latest sermon");
  await expect(page.locator("#next")).toHaveAttribute("href", `/${(await dates(page)).sort().at(-1)}.html`);
});

test("search ignores accents and capitals, and looks in points and passages", async ({ page }) => {
  await page.goto("/");
  const total = await rows(page).count();
  await page.getByLabel("Search sermons").fill("JEHOVA defensor");
  await expect(rows(page)).toHaveCount(1);
  await expect(page.locator("#found")).toHaveText(`1 of ${total} sermons`);
  await page.getByLabel("Search sermons").fill("hombre atrevido");
  await expect(rows(page)).toHaveCount(1);
  await page.getByLabel("Search sermons").fill("nothing like this");
  await expect(page.locator("#none")).toBeVisible();
  await page.getByLabel("Search sermons").fill("");
  await expect(rows(page)).toHaveCount(total);
});

test("every column sorts both ways", async ({ page }) => {
  await page.goto("/");
  const newest = await dates(page);
  expect(newest).toEqual([...newest].sort().reverse());
  await page.getByRole("button", { name: "Date" }).click();
  expect(await dates(page)).toEqual([...newest].sort());
  await expect(page.locator("th[data-key=date]")).toHaveAttribute("aria-sort", "ascending");
  await page.getByRole("button", { name: "Title" }).click();
  const titles = await rows(page).locator(".name").allInnerTexts();
  expect(titles).toEqual([...titles].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base", numeric: true })));
  await page.getByRole("button", { name: "Passage" }).click();
  const order = await rows(page).evaluateAll((all) => all.map((r) => Number((r as HTMLElement).dataset.passage)));
  expect(order).toEqual([...order].sort((a, b) => a - b));
  await page.getByRole("button", { name: "Language" }).click();
  await expect(rows(page).first()).toContainText("English");
  await page.getByRole("button", { name: "Language" }).click();
  await expect(rows(page).first()).toContainText("Spanish");
});

test("one timer for the whole site, with a reset button on every page", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-20T18:00:00Z") });
  await page.goto("/");
  await expect(page.locator("#timer")).toHaveText("0:00");
  await page.clock.runFor(3000);
  await expect(page.locator("#timer")).toHaveText("0:00"); // the list doesn't start it
  await page.locator("#next").click();
  await page.clock.runFor(65_000);
  expect(await seconds(page)).toBeGreaterThanOrEqual(64); // a sermon does
  await page.getByRole("link", { name: "All sermons" }).click();
  expect(await seconds(page)).toBeGreaterThanOrEqual(64);
  await page.reload();
  expect(await seconds(page)).toBeGreaterThanOrEqual(64);
  await page.getByRole("button", { name: "Reset timer" }).click();
  await expect(page.locator("#timer")).toHaveText("0:00");
  await page.clock.runFor(5000);
  expect(await seconds(page)).toBeGreaterThanOrEqual(4); // it was running, so it keeps running
  await page.locator("#timer").click();
  const paused = await seconds(page);
  await page.clock.runFor(5000);
  expect(await seconds(page)).toBe(paused);
  await page.getByRole("button", { name: "Reset timer" }).click();
  await page.clock.runFor(5000);
  await expect(page.locator("#timer")).toHaveText("0:00"); // it was paused, so it stays paused
});

test("a timer from another day doesn't come back", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-19T18:00:00Z") });
  await page.goto("/2026-12-20.html");
  await page.clock.runFor(60_000);
  await page.goto("about:blank");
  await page.clock.setSystemTime(new Date("2026-12-20T18:00:00Z"));
  await page.goto("/2026-12-20.html");
  expect(await seconds(page)).toBeLessThan(5);
});

test("the sermon's menu, text size, theme and mark", async ({ page }) => {
  await page.goto("/2026-11-22.html");
  await expect(page.locator("#sheet")).toBeHidden();
  await page.locator("#menuBtn").click();
  await page.locator("#toc a").last().click();
  await expect(page.locator("#sheet")).toBeHidden();
  await expect(page.locator("#nowLabel")).not.toHaveText("Sections");
  await page.locator("#menuBtn").click();
  const size = () => page.evaluate(() => getComputedStyle(document.body).fontSize);
  const before = await size();
  await page.locator("#bigger").click();
  expect(await size()).not.toBe(before);
  await page.locator("#themeBtn").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.locator("#closeSheet").click();
  const line = page.locator("main section p").nth(12);
  await line.click();
  await page.reload();
  await expect(line).toHaveClass(/mark/);
});

test("nothing is wider than the screen, and nothing fails", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  await page.goto("/");
  await noSidewaysScroll(page);
  for (const date of await dates(page)) {
    await page.goto(`/${date}.html`);
    await noSidewaysScroll(page);
    for (const id of ["#timer", "#resetTimer", "#menuBtn"]) expect((await page.locator(id).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  expect(errors).toEqual([]);
});

test("the offline copy saves the styles and script under the addresses the pages use", async ({ page, request }) => {
  const worker = await (await request.get("/sw.js")).text();
  await page.goto("/");
  const used = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("link[rel=stylesheet], script[src]")].map((e) => e.getAttribute("href") ?? e.getAttribute("src")));
  expect(used).toHaveLength(2);
  for (const address of used) {
    expect(address).toMatch(/\?v=[0-9a-f]{8}$/); // without it, a phone shows a new page with the old saved styles
    expect(worker).toContain(JSON.stringify(address));
  }
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`English and Spanish tags have their own colors (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    const color = (selector: string) => page.locator(selector).first().evaluate((e) => getComputedStyle(e).backgroundColor);
    await page.goto("/");
    const [english, spanish] = [await color(".lang-en"), await color(".lang-es")];
    expect(english).not.toBe(spanish);
    await page.goto("/2026-12-20.html");
    expect(await color(".lang")).toBe(english);
    await page.goto("/2026-12-13.html");
    expect(await color(".lang")).toBe(spanish);
  });
}
